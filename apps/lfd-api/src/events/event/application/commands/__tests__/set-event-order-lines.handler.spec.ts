import { EventSupplierListing } from "../../../../supplier/domain/ports/event-supplier-listing.js";
import type { EventSupplierState } from "../../../../supplier/domain/entities/event-supplier.js";
import { AT, day, declaredEvent } from "../../../domain/entities/__tests__/event-fixtures.js";
import { EventNotFoundError } from "../../../domain/errors/event-errors.js";
import {
  EventLineArticleNotFoundError,
  EventLinesOutdatedError,
} from "../../../domain/errors/event-line-errors.js";
import { EventOrderNotFoundError } from "../../../domain/errors/event-order-errors.js";
import {
  ADDRESS,
  agreedTerms,
} from "../../../domain/value-objects/__tests__/order-terms-fixtures.js";
import {
  type EventLineInput,
  SetEventOrderLinesCommand,
} from "../set-event-order-lines.command.js";
import { SetEventOrderLinesHandler } from "../set-event-order-lines.handler.js";
import { KnownArticles } from "./commerce-doubles.js";
import { ambient, InMemoryEventRepository } from "./event-doubles.js";

const WORKSHOP: EventSupplierState = {
  id: "atelier",
  name: "LFC",
  kind: "workshop",
  account: null,
  createdBy: "staff_1",
  createdAt: AT,
  updatedBy: "staff_1",
  updatedAt: AT,
  archivedAt: null,
};

class OnlyWorkshop extends EventSupplierListing {
  listed(): Promise<readonly EventSupplierState[]> {
    return Promise.resolve([WORKSHOP]);
  }
}

const CROISSANT: EventLineInput = {
  id: null,
  section: "Pains",
  label: "Croissant",
  sku: "VIE-001",
  quantity: 40,
  unit: null,
  note: null,
  incomplete: false,
  supplierId: "atelier",
};

function setup() {
  const events = new InMemoryEventRepository();
  const event = declaredEvent();
  event.setOrderTerms(agreedTerms(), "staff_1", AT);
  const fulfillment = { method: "delivery", address: ADDRESS } as const;
  const details = { name: "Buffet", day: day("2026-12-05"), time: null, fulfillment };
  event.addOrder("o1", details, { by: "staff_1", at: AT });
  events.saved.set(event.id, event);
  const articles = new KnownArticles([{ sku: "VIE-001", name: "Croissant", saleUnit: "piece" }]);
  const { clock, ids, uow, intents } = ambient();
  const handler = new SetEventOrderLinesHandler(
    events,
    new OnlyWorkshop(),
    articles,
    ids,
    clock,
    uow,
    intents,
  );
  return { events, event, articles, handler };
}

function setting(
  lines: readonly EventLineInput[],
  over: {
    readonly eventId?: string;
    readonly orderId?: string;
    readonly revision?: number;
    readonly key?: string;
  } = {},
) {
  const { eventId = "evt_1", orderId = "o1", revision = 0, key = "k1" } = over;
  return new SetEventOrderLinesCommand(eventId, orderId, revision, lines, "staff_2", key);
}

describe("SetEventOrderLinesHandler", () => {
  it("donne un identifiant aux lignes neuves, et lit le catalogue une fois", async () => {
    const { event, articles, handler } = setup();
    await handler.execute(setting([CROISSANT, { ...CROISSANT, note: "au beurre" }]));
    const lines = event.activeOrders[0]?.lines;
    expect(lines?.active.map(({ id }) => id)).toEqual(["evt_000001", "evt_000002"]);
    expect(lines?.revision).toBe(1);
    expect(articles.resolved).toEqual([["VIE-001"]]);
  });

  it("sans produit du catalogue, ne le lit pas", async () => {
    const { articles, handler } = setup();
    await handler.execute(setting([{ ...CROISSANT, sku: null }]));
    expect(articles.resolved).toEqual([]);
  });

  it("🔴 rejouée avec sa clé, rend son succès malgré sa révision dépassée", async () => {
    const { events, event, handler } = setup();
    await handler.execute(setting([CROISSANT]));
    await handler.execute(setting([CROISSANT]));
    expect(events.saves).toBe(1);
    expect(event.activeOrders[0]?.lines.active).toHaveLength(1);
    await expect(handler.execute(setting([CROISSANT], { key: "k2" }))).rejects.toThrow(
      EventLinesOutdatedError,
    );
  });

  it("n'écrit rien sur un produit, une commande ou un événement inconnus", async () => {
    const { events, handler } = setup();
    await expect(handler.execute(setting([{ ...CROISSANT, sku: "ABSENT" }]))).rejects.toThrow(
      EventLineArticleNotFoundError,
    );
    await expect(handler.execute(setting([], { orderId: "absente" }))).rejects.toThrow(
      EventOrderNotFoundError,
    );
    await expect(handler.execute(setting([], { eventId: "absent" }))).rejects.toThrow(
      EventNotFoundError,
    );
    expect(events.saves).toBe(0);
  });
});
