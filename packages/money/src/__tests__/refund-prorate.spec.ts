import { prorateRefund, type RefundRatePart } from "../refund-prorate.js";

const ttc = (parts: readonly RefundRatePart[]): number =>
  parts.reduce((total, part) => total + part.baseCents + part.vatCents, 0);

/** Ce qui reste après un remboursement, taux par taux. */
function after(left: readonly RefundRatePart[], back: readonly RefundRatePart[]): RefundRatePart[] {
  return left.map((part) => {
    const given = back.find((one) => one.rate === part.rate);
    return {
      rate: part.rate,
      baseCents: part.baseCents - (given?.baseCents ?? 0),
      vatCents: part.vatCents - (given?.vatCents ?? 0),
    };
  });
}

/** 10,55 € à 5,5 %, 11,00 € à 10 %, 6,00 € à 20 %. */
const THREE_RATES: readonly RefundRatePart[] = [
  { rate: 5.5, baseCents: 1_000, vatCents: 55 },
  { rate: 10, baseCents: 1_000, vatCents: 100 },
  { rate: 20, baseCents: 500, vatCents: 100 },
];

describe("prorateRefund", () => {
  it("rend chaque taux à l'identique quand le remboursement solde", () => {
    expect(prorateRefund(THREE_RATES, ttc(THREE_RATES))).toEqual(THREE_RATES);
  });

  it("partage un partiel au prorata, au centime, puis solde au reste exact", () => {
    for (let amount = 1; amount < ttc(THREE_RATES); amount += 1) {
      const first = prorateRefund(THREE_RATES, amount) ?? [];
      expect(ttc(first)).toBe(amount);
      const left = after(THREE_RATES, first);
      expect(left.every((part) => part.baseCents >= 0 && part.vatCents >= 0)).toBe(true);
      const last = prorateRefund(left, ttc(left)) ?? [];
      expect(ttc(first) + ttc(last)).toBe(ttc(THREE_RATES));
    }
  });

  it("donne le centime de reste au premier taux à égalité", () => {
    const even = [
      { rate: 5.5, baseCents: 95, vatCents: 5 },
      { rate: 10, baseCents: 91, vatCents: 9 },
    ];
    expect((prorateRefund(even, 1) ?? []).map((part) => part.rate)).toEqual([5.5]);
  });

  it("tait un taux qui ne porte plus rien", () => {
    const [first, ...others] = THREE_RATES;
    const left = [{ rate: first?.rate ?? 0, baseCents: 0, vatCents: 0 }, ...others];
    expect(prorateRefund(left, 100)?.map((part) => part.rate)).toEqual([10, 20]);
  });

  it.each([0, -1, 1.5, Number.NaN, 2_756])("refuse %p : rien de juste à rendre", (amount) => {
    expect(prorateRefund(THREE_RATES, amount)).toBeNull();
  });
});
