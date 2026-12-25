import {
  RetailReceiptMismatchError,
  RetailReceiptWithoutTtcError,
} from "../../errors/retail-receipt-errors.js";
import { retailReceiptOf } from "../retail-receipt.js";
import { BREAD_RATE, follow, line, paper, sale, SELLER } from "./retail-receipt.fixture.js";

const base = { seller: SELLER, method: "pickup" } as const;

describe("retailReceiptOf", () => {
  it("un taux : les articles, le total et la TVA de la vente", () => {
    const receipt = retailReceiptOf({ ...base, sale: sale(), papers: [paper()] });
    expect(receipt).toMatchObject({
      orderNumber: "ORD-1",
      settledOn: "2026-12-22",
      articlesCents: 2_100,
      gestures: [],
      totalCents: 2_100,
      rates: [BREAD_RATE],
      movements: [],
      netPaidCents: 2_100,
    });
  });

  it("remise, bon et port, signés, retombent sur la vente", () => {
    const receipt = retailReceiptOf({
      ...base,
      sale: sale(),
      papers: [
        paper([line({ lineTotalTtcCents: 2_400 })], {
          discountCents: 300,
          voucherCents: 500,
          deliveryFeeCents: 500,
        }),
      ],
    });
    expect(receipt.gestures).toEqual([
      { label: "Remise retrait Le Labo", cents: -300 },
      { label: "Bon de fidélité", cents: -500 },
      { label: "Livraison", cents: 500 },
    ]);
  });

  it("deux bons remis : le même article s'additionne, un article non parti se tait", () => {
    const half = line({ quantity: 2, unitPriceTtcCents: 525, lineTotalTtcCents: 1_050 });
    const gone = line({ sku: "TARTE", quantity: 0, lineTotalTtcCents: 0 });
    const receipt = retailReceiptOf({
      ...base,
      sale: sale(),
      papers: [paper([half, gone]), paper([half])],
    });
    expect(receipt.lines).toEqual([
      expect.objectContaining({ sku: "PAIN", quantity: 4, totalTtcCents: 2_100 }),
    ]);
  });

  it("le même article à deux prix garde deux lignes", () => {
    const receipt = retailReceiptOf({
      ...base,
      sale: sale(),
      papers: [
        paper([
          line({ unitPriceTtcCents: 2_000, lineTotalTtcCents: 2_000 }),
          line({ unitPriceTtcCents: 100, lineTotalTtcCents: 100 }),
        ]),
      ],
    });
    expect(receipt.lines).toHaveLength(2);
  });

  it("un remboursement partiel, puis son annulation : deux lignes datées, et le net", () => {
    const refunded = sale();
    follow(refunded, "2026-12-23T23:30:00.000Z", ["re_1", 700]);
    const partial = retailReceiptOf({ ...base, sale: refunded, papers: [paper()] });
    // 23:30 UTC en hiver, c'est déjà le lendemain à Paris.
    expect(partial.movements).toEqual([{ kind: "refund", day: "2026-12-24", ttcCents: 700 }]);
    expect(partial.netPaidCents).toBe(1_400);

    follow(refunded, "2026-12-26T10:00:00.000Z");
    const back = retailReceiptOf({ ...base, sale: refunded, papers: [paper()] });
    expect(back.movements.map((one) => [one.kind, one.day])).toEqual([
      ["refund", "2026-12-24"],
      ["cancellation", "2026-12-26"],
    ]);
    expect(back.netPaidCents).toBe(2_100);
    expect(back.totalCents).toBe(2_100);
  });

  it("refuse un détail qui ne fait pas la vente, d'un centime, en disant les deux", () => {
    const wrong = () =>
      retailReceiptOf({
        ...base,
        sale: sale(),
        papers: [paper([line({ lineTotalTtcCents: 2_101 })])],
      });
    expect(wrong).toThrow(RetailReceiptMismatchError);
    expect(wrong).toThrow(/ORD-1.*21,01 €.*21,00 €/u);
  });

  it("refuse sans papier, et un papier sans TTC figé", () => {
    expect(() => retailReceiptOf({ ...base, sale: sale(), papers: [] })).toThrow(
      RetailReceiptMismatchError,
    );
    const { ttcTerms: _terms, ...money } = paper().money;
    for (const broken of [paper([line({ unitPriceTtcCents: null })]), { ...paper(), money }]) {
      expect(() => retailReceiptOf({ ...base, sale: sale(), papers: [broken] })).toThrow(
        RetailReceiptWithoutTtcError,
      );
    }
  });

  it("sans TTC figé, se lit hors taxe : articles et gestes font le HT de la vente", () => {
    const { ttcTerms: _terms, ...money } = paper().money;
    const untaxed = {
      ...paper([
        line({
          unitPriceTtcCents: null,
          lineTotalTtcCents: null,
          unitPriceMillicents: 2_290_000,
          lineTotalCents: 2_290,
        }),
      ]),
      money: { ...money, discountCents: 300 },
    };
    const receipt = retailReceiptOf({
      ...base,
      sale: sale(),
      papers: [untaxed],
      pretaxOnly: true,
    });
    expect(receipt).toMatchObject({ lines: [], gestures: [], totalCents: 2_100 });
    expect(receipt.pretax).toMatchObject({
      articlesCents: 2_290,
      gestures: [{ label: "Remise retrait Le Labo", cents: -300 }],
      lines: [{ sku: "PAIN", unitPriceMillicents: 2_290_000, totalHtCents: 2_290 }],
    });
    expect(() =>
      retailReceiptOf({ ...base, sale: sale(), papers: [paper()], pretaxOnly: true }),
    ).not.toThrow();
    expect(() =>
      retailReceiptOf({
        ...base,
        sale: sale(),
        papers: [paper([line({ lineTotalCents: 1_991 })])],
        pretaxOnly: true,
      }),
    ).toThrow(RetailReceiptMismatchError);
  });

  describe("le cadeau de la commande", () => {
    const VALUE = { ttcCents: 800, millicents: 666_667 };
    const offered = (quantity: number, value = VALUE) =>
      line({ quantity, unitPriceTtcCents: null, lineTotalTtcCents: null, offered: value });
    const free = line({ unitPriceTtcCents: 0, lineTotalTtcCents: 0 });

    it("🔴 à 0 €, distinct d'une payée tombée à 0 €, additionné d'un bon à l'autre", () => {
      const receipt = retailReceiptOf({
        ...base,
        sale: sale(),
        papers: [paper([line(), free, offered(1)]), paper([offered(2), offered(0)])],
      });

      expect(receipt.lines.map((one) => [one.quantity, one.totalTtcCents, one.offered])).toEqual([
        [1, 2_100, undefined],
        [1, 0, undefined],
        [3, 0, VALUE],
      ]);
      expect(receipt).toMatchObject({ articlesCents: 2_100, totalCents: 2_100 });
      expect(receipt.rates).toEqual([BREAD_RATE]);
    });

    it("hors taxe aussi, à la valeur hors taxe", () => {
      const receipt = retailReceiptOf({
        ...base,
        sale: sale(),
        papers: [paper([line(), offered(2), offered(0)])],
        pretaxOnly: true,
      });

      expect(receipt.pretax?.articlesCents).toBe(1_990);
      expect(receipt.pretax?.lines.slice(1)).toEqual([
        expect.objectContaining({ quantity: 2, totalHtCents: 0, offered: VALUE }),
      ]);
    });
  });
});
