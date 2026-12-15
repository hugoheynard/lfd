import { EnteredReceiptMissingError } from "../../revaluation-errors.js";
import { priceGapLines } from "../price-gaps.js";
import { enteredLine, enteredReceipt, USD_RATE } from "./revaluation-fixtures.js";

const gap = {
  receiptId: "r1",
  orderItemId: "i1",
  pieces: 10,
  unitGapMinor: 40,
  currencyExponent: 2,
};

describe("priceGapLines — un écart de prix au taux de sa réception", () => {
  const receipts = new Map([
    ["r1", enteredReceipt([enteredLine({ perEuroMicros: USD_RATE })])],
    ["r2", enteredReceipt([enteredLine({ perEuroMicros: 1_100_000n, pieces: 4 })], "r2")],
  ]);

  it("convertit chaque réception à son taux, arrondi une fois par ligne", () => {
    const lines = priceGapLines(receipts, [gap, { ...gap, receiptId: "r2", pieces: 3 }]);
    // 4,00 $ ÷ 1,0832 et 1,20 $ ÷ 1,10.
    expect(lines.map((line) => line.amountMillicents)).toEqual([369_276n, 109_091n]);
    expect(lines.map((line) => line.quantity)).toEqual([10, 4]);
  });

  it("une baisse vaut exactement l'opposé de la hausse, et les deux s'annulent", () => {
    const down = { ...gap, unitGapMinor: -40 };
    expect(priceGapLines(receipts, [down])[0]?.amountMillicents).toBe(-369_276n);
    expect(priceGapLines(receipts, [gap, down])).toEqual([]);
  });

  it("suit l'exposant de la devise", () => {
    const [yen] = priceGapLines(receipts, [{ ...gap, currencyExponent: 0 }]);
    // 400 ¥ au même taux : cent fois 4,00.
    expect(yen?.amountMillicents).toBe(36_927_622n);
  });

  it("refuse une réception ou un article que le stock ne tient pas", () => {
    expect(() => priceGapLines(receipts, [{ ...gap, receiptId: "r9" }])).toThrow(
      EnteredReceiptMissingError,
    );
    expect(() => priceGapLines(receipts, [{ ...gap, orderItemId: "i9" }])).toThrow(
      EnteredReceiptMissingError,
    );
  });
});
