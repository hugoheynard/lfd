import { OrderRefund } from "../order-refund.js";
import { InvalidOrderRefundError } from "../refund-errors.js";

// La date n'est comparée à rien : elle est recopiée.
const AT = new Date("2026-03-01T10:00:00.000Z");

function projected(paidCents: number, refundedCents: number): OrderRefund {
  return OrderRefund.project({
    purchaseId: "p1",
    legalEntityId: "arcs",
    paidCents,
    refundedCents,
    at: AT,
  });
}

describe("OrderRefund (plan-e5 § 6.1)", () => {
  it("recopie la position de payment, telle quelle", () => {
    expect(projected(3000, 1500).snapshot()).toEqual({
      purchaseId: "p1",
      legalEntityId: "arcs",
      paidCents: 3000,
      refundedCents: 1500,
      updatedAt: AT,
    });
  });

  it("n'est complète que quand tout l'encaissé est rendu", () => {
    expect(projected(3000, 1500).isComplete).toBe(false);
    expect(projected(3000, 3000).isComplete).toBe(true);
    expect(projected(0, 0).isComplete).toBe(false);
  });

  it("refuse un remboursé au-delà de l'encaissé, en le nommant", () => {
    expect(() => projected(3000, 3001)).toThrow(InvalidOrderRefundError);
    expect(() => projected(3000, 3001)).toThrow(/3001 centimes pour 3000 encaissés/u);
  });

  it("refuse un montant qui n'est pas un entier positif de centimes", () => {
    expect(() => projected(30.5, 0)).toThrow(InvalidOrderRefundError);
    expect(() => projected(3000, -1)).toThrow(InvalidOrderRefundError);
  });
});
