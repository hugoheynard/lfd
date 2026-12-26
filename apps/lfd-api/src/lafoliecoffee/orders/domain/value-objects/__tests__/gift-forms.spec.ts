import {
  giftOf,
  giftSnapshotOf,
  markedLinesOf,
  withGiftLine,
  type OrderGiftLine,
} from "../gift-line.js";
import { OrderLine } from "../order-line.js";

/** Le cadeau sous ses deux formes (`plan-une-seule-bouteille.md`, § 3, « Les commandes d'avant »). */

const APART: OrderGiftLine = {
  offerId: "offer_1",
  sku: "CID",
  productName: "Cidre doux",
  vatRate: 20,
  quantity: 3,
  allergens: null,
  productId: "p_cidre",
  categoryId: null,
  madeToOrder: null,
  value: { millicents: 667_000, ttcCents: 800 },
  apart: true,
};
const { apart: _apart, value: _value, ...WRITTEN } = APART;
const PAID = OrderLine.create(
  {
    sku: "CID",
    productName: "Cidre doux",
    unitPriceMillicents: 667_000,
    vatRate: 20,
    quantity: 2,
    saleUnit: "piece",
  },
  "public",
).toSnapshot();

it("🔴 se lit pareil où qu'il soit rangé, et garde où", () => {
  expect(giftOf({ lines: [PAID], gift: APART })).toBe(APART);
  expect(giftOf({ lines: [giftSnapshotOf(APART, "public")] })).toEqual(WRITTEN);
  expect(giftOf({ lines: [PAID] })).toBeNull();
});

it("la ligne marquée ne porte ni la valeur ni le rangement : elle vaut 0 €", () => {
  const written = giftSnapshotOf(APART, "public");
  expect(written).toMatchObject({
    giftOfferId: "offer_1",
    lineTotalCents: 0,
    unitPriceTtcCents: 0,
  });
  expect(written).not.toHaveProperty("value");
  expect(written).not.toHaveProperty("apart");
});

it("payé et offert font deux lignes, la payée d'abord", () => {
  const order = { lines: [PAID], gift: APART };
  expect(markedLinesOf(order).map((line) => [line.quantity, line.giftOfferId])).toEqual([
    [2, undefined],
    [3, "offer_1"],
  ]);
  expect(withGiftLine(order, "public").map((line) => line.lineTotalCents)).toEqual([1_334, 0]);
});
