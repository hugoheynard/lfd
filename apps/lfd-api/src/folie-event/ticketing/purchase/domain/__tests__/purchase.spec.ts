import {
  NoCardAccountForEventError,
  NothingToRefundError,
  ResoldTicketsRemainError,
  ValidTicketsRemainError,
  PurchaseWithoutPriceError,
} from "../purchase-errors.js";
import { Purchase } from "../purchase.js";

// Les dates ne se comparent qu'entre elles.
const BORN = new Date("2026-03-01T10:00:00.000Z");
const PAID = new Date("2026-03-01T10:03:00.000Z");
const LATER = new Date("2026-03-02T09:00:00.000Z");

const SELECTION = {
  id: "sel1",
  legalEntityId: "arcs",
  eventId: "e1",
  email: "ana@example.fr",
  name: "Ana",
  terms: null,
};

/** La version relue entre deux « payer ». */
const REREAD = {
  versionId: "cgv-2",
  acceptedAt: PAID,
  entry: { minimumAge: null, entryConditions: null },
};

function opened(totalCents = 3000, cardAccount: string | null = "lfc-stripe"): Purchase {
  return Purchase.open({ id: "p1", selection: SELECTION, totalCents, cardAccount, at: BORN });
}

describe("Purchase (plan-e4 § 5.3)", () => {
  it("naît ouverte, avec son total, son compte et sans paiement", () => {
    expect(opened().snapshot()).toMatchObject({
      selectionId: "sel1",
      totalCents: 3000,
      cardAccount: "lfc-stripe",
      cardPaymentId: null,
      state: "open",
      paidAt: null,
    });
  });

  it("refuse une sélection gratuite, et un événement sans compte qui encaisse", () => {
    expect(() => opened(0)).toThrow(PurchaseWithoutPriceError);
    expect(() => opened(3000, null)).toThrow(NoCardAccountForEventError);
  });

  it("n'a qu'un paiement rattaché", () => {
    const purchase = opened();
    expect(purchase.attachPayment("pay1")).toBe(true);
    expect(purchase.attachPayment("pay2")).toBe(false);
    expect(purchase.snapshot().cardPaymentId).toBe("pay1");
  });

  it("se paie une fois, à l'heure du premier encaissement", () => {
    const purchase = opened();
    expect(purchase.settle(PAID, "fulfilled")).toBe(true);
    expect(purchase.settle(LATER, "unfulfilled")).toBe(false);
    expect(purchase.snapshot()).toMatchObject({ state: "paid", paidAt: PAID, overbooked: false });
  });

  it("note le dépassement de jauge, et la commande payée sans billets", () => {
    const overbooked = opened();
    overbooked.settle(PAID, "overbooked");
    expect(overbooked.snapshot()).toMatchObject({ state: "paid", overbooked: true });
    const unfulfilled = opened();
    unfulfilled.settle(PAID, "unfulfilled");
    expect(unfulfilled.snapshot().state).toBe("paid_unfulfilled");
  });

  it("se rembourse à la main quand il y a à rendre, une fois, qui et quand", () => {
    const unfulfilled = opened();
    unfulfilled.settle(PAID, "unfulfilled");
    expect(unfulfilled.refundByHand("marie", LATER, { cancelled: 0, valid: 0 })).toBe(true);
    expect(unfulfilled.refundByHand("paul", LATER, { cancelled: 0, valid: 0 })).toBe(false);
    expect(unfulfilled.snapshot()).toMatchObject({
      state: "refunded_by_hand",
      refundedByHandBy: "marie",
      refundedByHandAt: LATER,
    });
    const cancelledTicket = opened();
    cancelledTicket.settle(PAID, "fulfilled");
    expect(cancelledTicket.refundByHand("marie", LATER, { cancelled: 1, valid: 0 })).toBe(true);
  });

  /** Régression : un seul billet annulé faisait dire la commande remboursée, ses billets valides oubliés. */
  it("refuse de se dire remboursée tant qu'un billet payé reste valide", () => {
    const paid = opened();
    paid.settle(PAID, "fulfilled");
    expect(() => paid.refundByHand("marie", LATER, { cancelled: 1, valid: 3 })).toThrow(
      ValidTicketsRemainError,
    );
    expect(paid.snapshot().state).toBe("paid");
  });

  /** Régression : le vendeur d'un billet revendu sortait de « À rembourser » sans son argent. */
  it("un billet revendu pas encore remboursé et un autre billet dû : refusé, seul il se dit", () => {
    const paid = opened();
    paid.settle(LATER, "fulfilled");
    expect(() => paid.refundByHand("marie", LATER, { cancelled: 1, valid: 0, resold: 1 })).toThrow(
      ResoldTicketsRemainError,
    );
    expect(() => paid.refundByHand("marie", LATER, { cancelled: 0, valid: 0, resold: 2 })).toThrow(
      ResoldTicketsRemainError,
    );
    expect(paid.refundByHand("marie", LATER, { cancelled: 0, valid: 0, resold: 1 })).toBe(true);
  });

  it("refuse le remboursement d'une commande qui n'a rien à rendre", () => {
    expect(() => opened().refundByHand("marie", LATER, { cancelled: 0, valid: 0 })).toThrow(
      NothingToRefundError,
    );
    const paid = opened();
    paid.settle(PAID, "fulfilled");
    expect(() => paid.refundByHand("marie", LATER, { cancelled: 0, valid: 0 })).toThrow(
      NothingToRefundError,
    );
  });

  it("passe remboursée quand payment a tout rendu, une fois ; ni ouverte, ni remboursée à la main", () => {
    const paid = opened();
    paid.settle(PAID, "fulfilled");
    expect(paid.markRefunded()).toBe(true);
    expect(paid.markRefunded()).toBe(false);
    expect(paid.snapshot().state).toBe("refunded");
    const unfulfilled = opened();
    unfulfilled.settle(PAID, "unfulfilled");
    expect(unfulfilled.markRefunded()).toBe(true);
    expect(opened().markRefunded()).toBe(false);
    const byHand = opened();
    byHand.settle(PAID, "unfulfilled");
    byHand.refundByHand("marie", LATER, { cancelled: 0, valid: 0 });
    expect(byHand.markRefunded()).toBe(false);
    expect(byHand.snapshot().state).toBe("refunded_by_hand");
  });

  it("reprend son total et son compte tant qu'aucun paiement n'y est rattaché", () => {
    const purchase = opened();
    expect(purchase.reprice(4500, "lfc-other", REREAD)).toBe(true);
    expect(purchase.snapshot().terms).toEqual(REREAD);
    expect(purchase.snapshot()).toMatchObject({ totalCents: 4500, cardAccount: "lfc-other" });
    expect(() => purchase.reprice(0, "lfc-stripe", null)).toThrow(PurchaseWithoutPriceError);
    expect(() => purchase.reprice(1500, null, null)).toThrow(NoCardAccountForEventError);
    purchase.attachPayment("pay_1");
    expect(purchase.reprice(1500, "lfc-stripe", null)).toBe(false);
    expect(purchase.snapshot().totalCents).toBe(4500);
  });
});
