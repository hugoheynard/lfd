import { paymentModePeriodOf, type PaymentModeTally } from "../revenue-payment-modes.js";

const SPAN = { from: "2026-12-01", to: "2026-12-31" };
const tally = (over: Partial<PaymentModeTally>): PaymentModeTally => ({
  spanIndex: 0,
  companyId: "a",
  mode: "sepa_debit",
  orders: 1,
  revenueHtCents: 1_000,
  ...over,
});

describe("paymentModePeriodOf", () => {
  it("range un compte dans son mode principal, et le CA dans le mode de chaque commande", () => {
    const view = paymentModePeriodOf(SPAN, [
      tally({ mode: "bank_transfer", revenueHtCents: 9_000 }),
      tally({ mode: "card", revenueHtCents: 1_000, orders: 5 }),
      tally({ companyId: "b", mode: "card", revenueHtCents: 500 }),
    ]);

    expect(view).toEqual({
      ...SPAN,
      accounts: 2,
      revenueHtCents: 10_500,
      shares: [
        { mode: "sepa_debit", accounts: 0, revenueHtCents: 0 },
        { mode: "bank_transfer", accounts: 1, revenueHtCents: 9_000 },
        { mode: "card", accounts: 1, revenueHtCents: 1_500 },
        { mode: "card_link", accounts: 0, revenueHtCents: 0 },
        { mode: "unconfirmed", accounts: 0, revenueHtCents: 0 },
      ],
    });
  });

  it.each([
    ["le plus de commandes", { orders: 2 }, "card"],
    ["l'ordre d'affichage", { orders: 1 }, "sepa_debit"],
  ])("à CA égal, tranche par %s", (_label, card, expected) => {
    const view = paymentModePeriodOf(SPAN, [tally({ mode: "card", ...card }), tally({})]);

    expect(view.accounts).toBe(1);
    expect(view.shares.find((share) => share.accounts === 1)?.mode).toBe(expected);
  });

  it("rend tous les modes à zéro sans vente", () => {
    const view = paymentModePeriodOf(SPAN, []);
    expect(view.accounts).toBe(0);
    expect(view.shares.every((share) => share.revenueHtCents === 0)).toBe(true);
  });
});
