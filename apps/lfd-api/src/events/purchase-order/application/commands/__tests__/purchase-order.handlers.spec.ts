import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import {
  ambient,
  InMemoryEventRepository,
} from "../../../../event/application/commands/__tests__/event-doubles.js";
import {
  AT,
  day,
  declaredEvent,
} from "../../../../event/domain/entities/__tests__/event-fixtures.js";
import {
  lineRequest,
  lineSources,
} from "../../../../event/domain/entities/__tests__/event-lines-fixtures.js";
import {
  EventArchivedError,
  EventNotFoundError,
} from "../../../../event/domain/errors/event-errors.js";
import { EventOrderNotFoundError } from "../../../../event/domain/errors/event-order-errors.js";
import {
  ADDRESS,
  agreedTerms,
} from "../../../../event/domain/value-objects/__tests__/order-terms-fixtures.js";
import { KnownSuppliers } from "../../../../supplier/application/__tests__/known-suppliers.js";
import { EventContact } from "../../../../event/domain/value-objects/event-contact.js";
import type { EventSupplierState } from "../../../../supplier/domain/entities/event-supplier.js";
import { EventSupplierNotFoundError } from "../../../../supplier/domain/errors/event-supplier-errors.js";
import {
  PurchaseOrderAddressErasedError,
  PurchaseOrderNotFoundError,
  PurchaseOrderOrganizerMissingError,
  PurchaseOrderUnchangedError,
} from "../../../domain/errors/purchase-order-errors.js";
import { CancelPurchaseOrderCommand } from "../cancel-purchase-order.command.js";
import { CancelPurchaseOrderHandler } from "../cancel-purchase-order.handler.js";
import { IssuePurchaseOrderCommand } from "../issue-purchase-order.command.js";
import { IssuePurchaseOrderHandler } from "../issue-purchase-order.handler.js";
import { CountingNumbering, InMemoryPurchaseOrders } from "./purchase-order-doubles.js";

/** Archivé : ses lignes le citent encore. */
const KITCHEN: EventSupplierState = {
  id: "cuisine",
  name: "Cuisine",
  kind: "external",
  account: null,
  createdBy: "staff_1",
  createdAt: AT,
  updatedBy: "staff_1",
  updatedAt: AT,
  archivedAt: AT,
};

const HOTEL: EventSupplierState = { ...KITCHEN, id: "hotel", name: "Hôtel", archivedAt: null };

function setup(now = AT) {
  const events = new InMemoryEventRepository();
  const event = declaredEvent();
  event.setOrderTerms(agreedTerms(), "staff_1", AT);
  const gesture = { by: "staff_1", at: AT };
  const fulfillment = { method: "delivery", address: ADDRESS } as const;
  const details = { name: "Buffet", day: day("2026-12-05"), time: "17:30", fulfillment };
  event.setOrganizer({ id: "hotel", name: "Hôtel", isArchived: false }, AT);
  event.addOrder("o1", details, gesture);
  const lines = [lineRequest({ supplierId: "cuisine" })];
  event.setOrderLines("o1", { expectedRevision: 0, lines, sources: lineSources() }, gesture);
  events.saved.set(event.id, event);
  events.saved.set("evt_2", declaredEvent("Ailleurs"));
  const files = new InMemoryPurchaseOrders(new Map([["o1", "evt_1"]]));
  const numbering = new CountingNumbering();
  const { ids, uow, intents } = ambient();
  const clock = new FixedClock(now);
  return {
    event,
    files,
    numbering,
    issue: new IssuePurchaseOrderHandler(
      events,
      new KnownSuppliers([KITCHEN, HOTEL]),
      files,
      numbering,
      ids,
      clock,
      uow,
      intents,
    ),
    cancel: new CancelPurchaseOrderHandler(events, files, clock, uow),
  };
}

function issuing(
  over: {
    readonly event?: string;
    readonly order?: string;
    readonly supplier?: string;
    readonly key?: string;
  } = {},
) {
  const { event = "evt_1", order = "o1", supplier = "cuisine", key = "k1" } = over;
  return new IssuePurchaseOrderCommand(event, order, supplier, 1, "staff_2", key);
}

describe("IssuePurchaseOrderHandler", () => {
  it("rend l'identifiant, et nomme la société à livrer sans contact", async () => {
    const { files, issue } = setup();
    const id = await issue.execute(issuing());
    expect(files.rows.get(id)).toMatchObject({
      number: "BC-2026-0001",
      issuedBy: "staff_2",
      issuedAt: AT,
      content: { supplierName: "Cuisine", organizerName: "Hôtel" },
      recipient: { kind: "known", name: "Office du tourisme", phone: null },
    });
  });

  it("🔴 numérote à l'année de Paris, pas à l'année UTC", async () => {
    const { numbering, issue } = setup(new Date(Date.UTC(2026, 11, 31, 23, 30)));
    await issue.execute(issuing());
    expect(numbering.asked).toEqual([2027]);
  });

  it("rejouée avec sa clé, n'émet qu'un bon ; avec une autre, dit que rien n'a changé", async () => {
    const { files, numbering, issue } = setup();
    expect(await issue.execute(issuing())).toBe(await issue.execute(issuing()));
    await expect(issue.execute(issuing({ key: "k2" }))).rejects.toThrow(
      PurchaseOrderUnchangedError,
    );
    expect(files.rows.size).toBe(1);
    expect(numbering.asked).toHaveLength(1);
  });

  it("refuse un événement, une commande ou un fournisseur inconnus, et un événement archivé", async () => {
    const { event, files, issue } = setup();
    await expect(issue.execute(issuing({ event: "absent" }))).rejects.toThrow(EventNotFoundError);
    await expect(issue.execute(issuing({ order: "x" }))).rejects.toThrow(EventOrderNotFoundError);
    await expect(issue.execute(issuing({ supplier: "x" }))).rejects.toThrow(
      EventSupplierNotFoundError,
    );
    event.archive(AT);
    await expect(issue.execute(issuing())).rejects.toThrow(EventArchivedError);
    expect(files.rows.size).toBe(0);
  });
});

describe("ce qui manque à l'événement pour émettre", () => {
  it("🔴 sans organisateur, ou l'adresse effacée, rien ne part", async () => {
    const unorganized = setup();
    unorganized.event.setOrganizer(null, AT);
    await expect(unorganized.issue.execute(issuing())).rejects.toThrow(
      PurchaseOrderOrganizerMissingError,
    );
    const erased = setup();
    const roy = EventContact.of({ name: "Mme Roy", phone: null, email: null });
    erased.event.setContact(roy, "staff_1", AT);
    erased.event.removeContact(AT);
    await expect(erased.issue.execute(issuing())).rejects.toThrow(PurchaseOrderAddressErasedError);
    expect([unorganized.files.rows.size, erased.files.rows.size]).toEqual([0, 0]);
  });
});

describe("CancelPurchaseOrderHandler", () => {
  it("annule, même sur un événement archivé", async () => {
    const { event, files, issue, cancel } = setup();
    const id = await issue.execute(issuing());
    event.archive(AT);
    await cancel.execute(new CancelPurchaseOrderCommand("evt_1", id, "staff_3"));
    expect(files.rows.get(id)).toMatchObject({ status: "cancelled", closedBy: "staff_3" });
  });

  it("404 sur le bon d'un autre événement", async () => {
    const { files, issue, cancel } = setup();
    const id = await issue.execute(issuing());
    await expect(
      cancel.execute(new CancelPurchaseOrderCommand("evt_2", id, "staff_3")),
    ).rejects.toThrow(PurchaseOrderNotFoundError);
    expect(files.rows.get(id)?.status).toBe("issued");
  });
});
