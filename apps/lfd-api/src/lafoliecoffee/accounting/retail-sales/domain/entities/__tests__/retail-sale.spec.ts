import { FixedIdGenerator } from "../../../../../../platform/id/fixed-id-generator.js";
import {
  RefundExceedsRetailSaleError,
  RetailSaleTotalMismatchError,
  RetailSaleVatMismatchError,
  RetailSaleWithoutPaymentAccountError,
} from "../../errors/retail-sale-errors.js";
import { RetailSaleAmounts } from "../../value-objects/retail-sale-amounts.js";
import {
  RetailSale,
  type MovementStamp,
  type RecordRetailSaleInput,
  type SaleRefund,
} from "../retail-sale.js";

const ACCOUNT = "lfc-stripe";
const AT = new Date(0);
/** La carte a payé la vente, sans trop-perçu. */
const CHARGED = 2_700;

const AMOUNTS = RetailSaleAmounts.of([
  { rate: 5.5, htCents: 1_990, vatCents: 110, ttcCents: 2_100 },
  { rate: 20, htCents: 500, vatCents: 100, ttcCents: 600 },
]);

function input(over: Partial<RecordRetailSaleInput> = {}): RecordRetailSaleInput {
  return {
    id: "sale_1",
    orderId: "ord_1",
    orderNumber: "ORD-1",
    legalEntityId: "le_1",
    settledOn: "2026-12-22",
    amounts: AMOUNTS,
    billable: {
      totalCents: 2_700,
      vatShares: [
        { rate: 5.5, amountCents: 110 },
        { rate: 20, amountCents: 100 },
      ],
    },
    paymentAccounts: [ACCOUNT],
    refunds: [],
    recordedAt: AT,
    ...over,
  };
}

function refund(refundId: string, amountCents: number, adjustment = false): SaleRefund {
  return { refundId, amountCents, adjustment, paymentAccount: ACCOUNT };
}

function stamp(): MovementStamp {
  const ids = new FixedIdGenerator("mv");
  return { nextId: () => ids.next(), at: AT };
}

describe("RetailSale.record", () => {
  it("fige les montants, et un seul compte pour deux paiements du même compte", () => {
    const sale = RetailSale.record(input({ paymentAccounts: [ACCOUNT, "autre", ACCOUNT] }));
    expect(sale.toState()).toMatchObject({ amounts: AMOUNTS, absorbedRefundIds: [] });
    expect(sale.toState().paymentAccounts).toEqual([ACCOUNT, "autre"]);
    expect(sale.isNew).toBe(true);
  });

  it("admet un taux sans TVA, que le solde tait", () => {
    const exempt = RetailSaleAmounts.of([
      { rate: 0, htCents: 300, vatCents: 0, ttcCents: 300 },
      ...AMOUNTS.rates,
    ]);
    const billable = { ...input().billable, totalCents: 3_000 };
    expect(RetailSale.record(input({ amounts: exempt, billable })).remaining.ttcCents).toBe(3_000);
  });

  it("refuse un détail qui ne fait pas le solde, ou une vente nulle", () => {
    const { vatShares } = input().billable;
    expect(() => RetailSale.record(input({ billable: { totalCents: 2_701, vatShares } }))).toThrow(
      RetailSaleTotalMismatchError,
    );
    expect(() =>
      RetailSale.record(
        input({ amounts: RetailSaleAmounts.of([]), billable: { totalCents: 0, vatShares: [] } }),
      ),
    ).toThrow(RetailSaleTotalMismatchError);
  });

  it.each([
    [
      "différente",
      [
        { rate: 5.5, amountCents: 109 },
        { rate: 20, amountCents: 101 },
      ],
    ],
    ["tue au solde", [{ rate: 5.5, amountCents: 110 }]],
    [
      "d'un taux que la vente ne porte pas",
      [
        { rate: 5.5, amountCents: 110 },
        { rate: 20, amountCents: 100 },
        { rate: 10, amountCents: 1 },
      ],
    ],
  ])("refuse une TVA %s", (_case, vatShares) => {
    expect(() => RetailSale.record(input({ billable: { totalCents: 2_700, vatShares } }))).toThrow(
      RetailSaleVatMismatchError,
    );
  });

  it("refuse une vente sans compte d'encaissement", () => {
    expect(() => RetailSale.record(input({ paymentAccounts: [] }))).toThrow(
      RetailSaleWithoutPaymentAccountError,
    );
  });
});

describe("RetailSale.followRefunds", () => {
  it("absorbe l'ajustement d'avant la vente, suit celui d'après", () => {
    const before = refund("re_before", 300, true);
    const sale = RetailSale.record(input({ refunds: [before] }));
    sale.followRefunds([before], CHARGED, stamp());
    expect(sale.toState().absorbedRefundIds).toEqual(["re_before"]);
    expect(sale.newMovements).toEqual([]);

    sale.followRefunds([before, refund("re_after", 200, true)], CHARGED, stamp());
    expect(sale.newMovements.map((one) => [one.refundId, one.kind])).toEqual([
      ["re_after", "refund"],
    ]);
  });

  it("partage un partiel, puis rend le reste exact taux par taux", () => {
    const sale = RetailSale.record(input());
    const first = refund("re_1", 1_001);
    sale.followRefunds([first], CHARGED, stamp());
    const left = sale.remaining;
    sale.followRefunds([first, refund("re_2", 1_699)], CHARGED, stamp());
    expect(sale.newMovements[1]?.amounts.rates).toEqual(left.rates);
    expect(sale.remaining.ttcCents).toBe(0);
  });

  it("annule un remboursement disparu, aux montants et au compte exacts, une seule fois", () => {
    const sale = RetailSale.record(input());
    const given = stamp();
    sale.followRefunds([refund("re_1", 1_001)], CHARGED, given);
    sale.followRefunds([], CHARGED, given);
    sale.followRefunds([], CHARGED, given);
    const [taken, back, ...others] = sale.newMovements;
    expect(others).toEqual([]);
    expect(back).toEqual({ ...taken, id: "mv_000002", kind: "cancellation" });
    expect(sale.remaining.rates).toEqual(AMOUNTS.rates);
  });

  it("rend d'abord ce qui est annulé : le suivant peut reprendre toute la vente", () => {
    const sale = RetailSale.record(input());
    const given = stamp();
    sale.followRefunds([refund("re_1", 2_700)], CHARGED, given);
    expect(sale.followRefunds([refund("re_2", 2_700)], CHARGED, given)).toEqual([]);
    expect(sale.newMovements.map((one) => one.kind)).toEqual(["refund", "cancellation", "refund"]);
  });

  it("n'ajoute rien à un rejeu, relu de la base compris", () => {
    const sale = RetailSale.record(input());
    const refunds = [refund("re_1", 500)];
    sale.followRefunds(refunds, CHARGED, stamp());
    const stored = RetailSale.fromState(sale.toState(), sale.movements);
    stored.followRefunds(refunds, CHARGED, stamp());
    expect(stored.newMovements).toEqual([]);
    expect(stored.isNew).toBe(false);
  });

  it("nomme le remboursement qu'elle ne peut pas porter, et suit les autres", () => {
    const sale = RetailSale.record(input());
    const refused = sale.followRefunds(
      [refund("re_big", 9_999), refund("re_ok", 100)],
      CHARGED,
      stamp(),
    );
    expect(refused).toHaveLength(1);
    expect(refused[0]).toBeInstanceOf(RefundExceedsRetailSaleError);
    expect(sale.newMovements.map((one) => one.refundId)).toEqual(["re_ok"]);
  });

  /**
   * Régression : un ajustement absorbé, refusé ensuite par la banque puis rendu
   * à nouveau, était déduit une seconde fois de la vente.
   */
  it("ne déduit pas deux fois un ajustement absorbé qui échoue puis est rendu à nouveau", () => {
    const charged = 3_000;
    const sale = RetailSale.record(input({ refunds: [refund("re_adj", 300, true)] }));
    sale.followRefunds([], charged, stamp());
    expect(sale.newMovements).toEqual([]);

    const again = refund("re_adj_again", 300, true);
    sale.followRefunds([again], charged, stamp());
    expect(sale.newMovements).toEqual([]);

    // Un vrai retour total passe ensuite, et l'ajustement n'y ajoute toujours rien.
    const refused = sale.followRefunds([again, refund("re_all", 2_700)], charged, stamp());
    expect(refused).toEqual([]);
    expect(sale.newMovements.map((one) => one.refundId)).toEqual(["re_all"]);
    expect(sale.remaining.ttcCents).toBe(0);
  });

  it("déduit la part neuve d'un ajustement plus grand que celui qui a échoué", () => {
    const sale = RetailSale.record(input({ refunds: [refund("re_adj", 300, true)] }));
    sale.followRefunds([refund("re_bigger", 500, true)], 3_000, stamp());
    expect(sale.remaining.ttcCents).toBe(2_500);
  });
});
