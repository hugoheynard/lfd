import { POINTAGE_MAX_ORDERS } from "@lfd/backoffice-contracts";

import { frozenOrder } from "../../../../domain/services/__tests__/collection-fixtures.js";
import type { InvoiceableOrder } from "../../../../domain/services/monthly-invoicing.js";
import { PointageBatchInvalidError } from "../../errors/pointage-errors.js";
import { pointageBatchOf, pointageFaults } from "../pointage-batch.js";
import { pointageGapsOf } from "../pointage-gaps.js";

/** Les dates sont des données de bon, jamais comparées à l'horloge. */
const PLACED = new Date("2026-03-02T08:00:00.000Z");

function order(id: string, overrides: Partial<InvoiceableOrder> = {}): InvoiceableOrder {
  const orderNumber = `ORD-${id}`;
  return {
    orderId: id,
    orderNumber,
    companyId: "c_port",
    placedAt: PLACED,
    receivedOn: "2026-03-03",
    billedCompanyId: null,
    frozen: frozenOrder(orderNumber, PLACED),
    deliveryNoteNumbers: [],
    budgetCommitment: null,
    notPointed: false,
    adjustmentPendingSince: null,
    ...overrides,
  };
}

describe("pointageBatchOf — le lot d'un geste", () => {
  it("sans doublon", () => {
    expect(pointageBatchOf(["a", "b", "a"])).toEqual(["a", "b"]);
  });

  it("refuse un lot vide, ou plus large que la borne", () => {
    expect(() => pointageBatchOf([])).toThrow(PointageBatchInvalidError);
    const many = Array.from({ length: POINTAGE_MAX_ORDERS + 1 }, (_, i) => `o${String(i)}`);
    expect(() => pointageBatchOf(many)).toThrow(/au plus 500 bons/u);
    expect(pointageBatchOf(many.slice(0, POINTAGE_MAX_ORDERS))).toHaveLength(POINTAGE_MAX_ORDERS);
  });
});

describe("pointageGapsOf — les écarts de v1", () => {
  it("un bon soldé, cohérent, sans arrêt ouvert : aucun", () => {
    expect(pointageGapsOf(order("1"), false)).toEqual([]);
  });

  it("nomme chaque écart qu'il porte", () => {
    expect(pointageGapsOf(order("1", { settlement: "unsettled" }), true)).toEqual([
      "unsettled",
      "open_stop",
    ]);
    expect(pointageGapsOf(order("2", { settlement: "awaiting_remainder" }), false)).toEqual([
      "awaiting_remainder",
    ]);
    expect(pointageGapsOf(order("3", { receivedOn: null }), false)).toEqual(["delivery_unknown"]);
    const broken = order("4");
    expect(
      pointageGapsOf({ ...broken, frozen: { ...broken.frozen, totalCents: 1_001 } }, false),
    ).toEqual(["inconsistent"]);
  });
});

describe("pointageGapsOf — un bon au compte à zéro (lot Z2)", () => {
  it("ramené à zéro par une remise, il se pointe comme un bon payant", () => {
    const zero = order("z");
    const frozen = {
      ...zero.frozen,
      discountCents: 948,
      vatShares: [{ rate: 5.5, amountCents: 0 }],
      vatCents: 0,
      totalCents: 0,
    };
    expect(pointageGapsOf({ ...zero, frozen }, false)).toEqual([]);
    expect(
      pointageFaults({
        batch: ["z"],
        found: [{ ...zero, frozen }],
        follows: [],
        payerId: "c_port",
        openStops: new Set<string>(),
      }),
    ).toEqual([]);
  });
});

describe("pointageFaults — pourquoi des bons ne se pointent pas", () => {
  const base = { follows: [], payerId: "c_port", openStops: new Set<string>() };

  it("un lot sans fautif passe", () => {
    expect(pointageFaults({ ...base, batch: ["1"], found: [order("1")] })).toEqual([]);
  });

  it("nomme chaque fautif : absent de toute facture, d'un autre client, porteur d'un écart", () => {
    const faults = pointageFaults({
      ...base,
      batch: ["1", "2", "3", "4"],
      found: [
        order("1"),
        order("2", { billedCompanyId: "c_other" }),
        order("3", { settlement: "unsettled" }),
      ],
      openStops: new Set(["1"]),
    });

    expect(faults).toEqual([
      expect.stringMatching(/^ORD-1 \(un arrêt de tournée est resté ouvert/u),
      "ORD-2 (facturé à un autre client)",
      expect.stringMatching(/^ORD-3 \(remis, solde non posé/u),
      expect.stringMatching(/^la commande 4 n'est dans aucune facture à venir/u),
    ]);
  });
});
