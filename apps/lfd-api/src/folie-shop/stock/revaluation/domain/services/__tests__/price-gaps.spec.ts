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

  it("convertit chaque réception à son taux, puis réunit l'article en une revalorisation", () => {
    const lines = priceGapLines(receipts, [gap, { ...gap, receiptId: "r2", pieces: 3 }]);
    // 4,00 $ ÷ 1,0832 et 1,20 $ ÷ 1,10, sur les dix pièces de l'une et les quatre de l'autre.
    expect(lines).toMatchObject([{ amountMillicents: 369_276n + 109_091n, quantity: 14 }]);
  });

  it("se pose à l'entrepôt de la première réception, quel que soit l'ordre des lignes", () => {
    const elsewhere = { locationId: "x", binId: "x-gen" };
    const two = new Map([
      ["r1", enteredReceipt([enteredLine({})])],
      ["r2", { ...enteredReceipt([enteredLine({})], "r2"), place: elsewhere }],
    ]);
    const [line] = priceGapLines(two, [{ ...gap, receiptId: "r2" }, gap]);
    expect(line?.place.locationId).toBe("w");
  });

  it("une réception que la facture ne vise pas pour cet article n'y compte pas", () => {
    const mixed = new Map([
      ["r1", enteredReceipt([enteredLine({})])],
      [
        "r2",
        enteredReceipt(
          [enteredLine({}), enteredLine({ orderItemId: "i2", sku: "SKU-B", pieces: 5 })],
          "r2",
        ),
      ],
    ]);
    const lines = priceGapLines(mixed, [gap, { ...gap, receiptId: "r2", orderItemId: "i2" }]);
    expect(lines).toMatchObject([
      { itemRef: "SKU-A", quantity: 10 },
      { itemRef: "SKU-B", quantity: 5 },
    ]);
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
