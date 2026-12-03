import { frozenOrder } from "../../../../domain/services/__tests__/collection-fixtures.js";
import type { InvoiceableOrder } from "../../../../domain/services/monthly-invoicing.js";
import { orderBlockersOf } from "../closure-board-group.js";
import { pointageFaults } from "../pointage-batch.js";
import { pointageGapsOf } from "../pointage-gaps.js";

/**
 * Une proposition vivante est un écart du pointage et un bloqueur de la vue
 * par clôture (`le-pointage-et-les-rattrapages.md`). Dates de bon, jamais
 * comparées à l'horloge.
 */
const PLACED = new Date("2026-03-02T08:00:00.000Z");
const PROPOSED = new Date("2026-03-04T08:00:00.000Z");

function order(id: string, pending: boolean): InvoiceableOrder {
  return {
    orderId: id,
    orderNumber: `ORD-${id}`,
    companyId: "c_port",
    placedAt: PLACED,
    receivedOn: "2026-03-03",
    billedCompanyId: null,
    frozen: frozenOrder(`ORD-${id}`, PLACED),
    deliveryNoteNumbers: [],
    budgetCommitment: null,
    notPointed: false,
    adjustmentPendingSince: pending ? PROPOSED : null,
  };
}

describe("l'écart `proposal_pending`", () => {
  it("se lit sur la marque du bon", () => {
    expect(pointageGapsOf(order("1", true), false)).toEqual(["proposal_pending"]);
    expect(pointageGapsOf(order("1", false), false)).toEqual([]);
  });

  it("refuse le lot en entier, en nommant le bon et la sortie", () => {
    const faults = pointageFaults({
      batch: ["1", "2"],
      found: [order("1", false), order("2", true)],
      follows: [],
      payerId: "c_port",
      openStops: new Set(),
    });

    expect(faults).toEqual([
      expect.stringContaining("ORD-2 (un rattrapage proposé attend sa validation"),
    ]);
  });
});

describe("le bloqueur `adjustment_pending` de la vue par clôture", () => {
  it("retient le groupe dont un bon facturable attend une validation", () => {
    expect(orderBlockersOf([order("1", false), order("2", true)])).toEqual(["adjustment_pending"]);
    expect(orderBlockersOf([order("1", false)])).toEqual([]);
  });
});
