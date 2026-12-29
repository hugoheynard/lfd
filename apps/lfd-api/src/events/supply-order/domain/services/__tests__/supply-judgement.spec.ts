import type { Event } from "../../../../event/domain/entities/event.js";
import { AT, day, period } from "../../../../event/domain/entities/__tests__/event-fixtures.js";
import { agreedTerms } from "../../../../event/domain/value-objects/__tests__/order-terms-fixtures.js";
import { DAY, suppliedEvent, workshopOrder } from "../../../application/__tests__/supply-scene.js";
import { type LinkedOrderStanding, SupplyOrderFile } from "../../entities/supply-order-file.js";
import { assertSuppliable, type SupplySubject } from "../supply-judgement.js";

const LINK = { id: "lien_1", purchaseOrderId: "bon_1", orderId: "ord_1" };

function subject(over: Partial<SupplySubject> = {}): SupplySubject {
  return {
    event: suppliedEvent(),
    purchaseOrder: workshopOrder(),
    file: SupplyOrderFile.rehydrate("o1", "atelier", null),
    linked: null,
    ...over,
  };
}

function changed(change: (event: Event) => void): Partial<SupplySubject> {
  const event = suppliedEvent();
  change(event);
  return { event };
}

const taken = (linked: LinkedOrderStanding | null): Partial<SupplySubject> => ({
  file: SupplyOrderFile.rehydrate("o1", "atelier", LINK),
  linked,
});

const closed = (status: "replaced" | "cancelled"): Partial<SupplySubject> => ({
  purchaseOrder: workshopOrder({ status, closedBy: "staff_1", closedAt: AT }),
});

describe("assertSuppliable", () => {
  it("laisse passer le bon en vigueur de l'atelier, à son jour", () => {
    expect(() => {
      assertSuppliable(subject(), DAY);
    }).not.toThrow();
  });

  it("laisse passer quand la commande d'avant est annulée", () => {
    expect(() => {
      assertSuppliable(subject(taken({ orderNumber: "LFC-1", state: "cancelled" })), DAY);
    }).not.toThrow();
  });

  it.each([
    [
      "un bon d'une autre entité",
      { purchaseOrder: { ...workshopOrder(), supplierKind: "external" } },
      "events.supply.not_workshop",
    ],
    ["un bon remplacé", closed("replaced"), "events.supply.purchase_order_closed"],
    ["un bon annulé", closed("cancelled"), "events.supply.purchase_order_closed"],
    [
      "un événement archivé",
      changed((event) => {
        event.archive(AT);
      }),
      "events.archived",
    ],
    [
      "une commande d'événement retirée",
      changed((event) => {
        event.archiveOrder("o1", { by: "staff_1", at: AT }, []);
      }),
      "events.order.not_found",
    ],
    [
      "un client enregistré",
      changed((event) => {
        event.setOrderTerms(agreedTerms(), "staff_1", AT);
      }),
      "events.supply.registered_customer",
    ],
    [
      "un client effacé",
      changed((event) => {
        event.removeContact(AT);
      }),
      "events.supply.customer_missing",
    ],
    [
      "un événement interne",
      changed((event) => {
        event.removeContact(AT);
        event.setKind("internal", AT);
      }),
      "events.supply.registered_customer",
    ],
    [
      "un événement déplacé depuis le bon",
      changed((event) => {
        event.reschedule(period("2026-12-06"), AT);
      }),
      "events.supply.event_moved",
    ],
    [
      "une commande encore à faire",
      taken({ orderNumber: "LFC-1", state: "open" }),
      "events.supply.already_ordered",
    ],
    [
      "une commande déjà remise",
      taken({ orderNumber: "LFC-1", state: "done" }),
      "events.supply.already_ordered",
    ],
    ["une commande que le commerce ne connaît plus", taken(null), "events.supply.already_ordered"],
  ] satisfies readonly [string, Partial<SupplySubject>, string][])(
    "🔴 refuse %s",
    (_case, over, code) => {
      expect(() => {
        assertSuppliable(subject(over), DAY);
      }).toThrow(expect.objectContaining({ code }) as Error);
    },
  );

  it("🔴 refuse un autre jour que celui du bon, en nommant les deux", () => {
    expect(() => {
      assertSuppliable(subject(), day("2026-12-06").value);
    }).toThrow(/2026-12-05.*2026-12-06/u);
  });
});
