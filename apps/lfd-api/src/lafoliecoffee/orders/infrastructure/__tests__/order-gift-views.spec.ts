import { correctedArticlesOf } from "../../application/queries/admin-order-adjustments-view.js";
import { correctionRecord } from "../../supplement/application/__tests__/adjustment-reading-doubles.js";
import { toDeliveryNoteOrder, type DeliveryNoteOrderRow } from "../delivery-note-order.row.js";
import { offeredRead } from "../offered-share.json.js";
import { giftDataOf, giftOfRow, preparedGiftOf } from "../order-gift.columns.js";

/** Le cadeau rangé à part, de la base vers le domaine et le bon (`plan-une-seule-bouteille.md`). */

const ROW = {
  offerId: "offer_1",
  sku: "CID",
  productNameSnapshot: "Cidre doux",
  vatRate: { toNumber: () => 20 },
  quantity: 3,
  allergens: null,
  productId: "p_1",
  categoryId: null,
  madeToOrder: false,
  valueMillicents: 667_000,
  valueTtcCents: null,
};

it("se relit à part, sa valeur telle que figée, et se réécrit pareil", () => {
  const gift = giftOfRow(ROW);
  expect(gift).toMatchObject({ apart: true, value: { millicents: 667_000, ttcCents: null } });
  expect(gift === null ? null : giftDataOf(gift)).toMatchObject({
    offerId: "offer_1",
    vatRate: 20,
    valueMillicents: 667_000,
    valueTtcCents: null,
  });
  expect(giftOfRow({ ...ROW, valueMillicents: null })).not.toHaveProperty("value");
  expect(giftOfRow(null)).toBeNull();
  expect(preparedGiftOf(null)).toBeNull();
});

const PAID: DeliveryNoteOrderRow["lines"][number] = {
  sku: "CID",
  productNameSnapshot: "Cidre doux",
  unitPriceMillicents: 667_000,
  vatRate: { toNumber: () => 20 },
  quantity: 2,
  saleUnit: "piece",
  lineTotalCents: 1_334,
  unitPriceTtcCents: null,
  lineTotalTtcCents: null,
  pickupDiscountEligible: true,
  giftOfferId: null,
  options: [],
};
const ORDER: DeliveryNoteOrderRow = {
  id: "ord_1",
  orderNumber: "ORD-1",
  subtotalCents: 1_334,
  discountCents: 0,
  voucherDiscountCents: 0,
  deliveryFeeCents: 0,
  deliveryVatMode: null,
  lateFeeCents: 0,
  lateFeeAdjustment: null,
  vatShares: null,
  vatCents: 267,
  totalCents: 1_601,
  vatMethod: "line_ht",
  discountTtcCents: null,
  voucherTtcCents: null,
  deliveryFeeTtcCents: null,
  ttcByRate: null,
  lines: [PAID],
  gift: ROW,
};
const shapeOf = (row: DeliveryNoteOrderRow) =>
  toDeliveryNoteOrder(row).lines.map((line) => [line.quantity, line.lineTotalCents, line.gift]);

it("🔴 le bon porte deux lignes du même article : la payée, puis l'offerte à 0 €", () => {
  expect(shapeOf(ORDER)).toEqual([
    [2, 1_334, false],
    [3, 0, true],
  ]);
});

it("une commande d'avant : sa ligne marquée reste où elle est, à sa quantité", () => {
  const written = {
    ...PAID,
    unitPriceMillicents: 0,
    lineTotalCents: 0,
    quantity: 3,
    giftOfferId: "offer_1",
  };
  expect(shapeOf({ ...ORDER, lines: [written, { ...PAID, sku: "GAL" }], gift: null })).toEqual([
    [3, 0, true],
    [2, 1_334, false],
  ]);
});

it("la part offerte se relit telle qu'écrite, et refuse une forme impossible", () => {
  expect(offeredRead(undefined, 4)).toEqual({});
  expect(offeredRead(3, 4)).toEqual({ offered: 3 });
  for (const wrong of [5, -1, 1.5, "3", null]) {
    expect(offeredRead(wrong, 4)).toBeNull();
  }
});

it("🔴 la fiche ne dit pas « commandé 2, livré 5 » : payé et offert s'y comptent à part", () => {
  const cider = { sku: "CID", productName: "Cidre doux", saleUnit: "piece" as const };
  const articles = correctedArticlesOf(
    correctionRecord({ departing: [{ sku: "CID", quantity: 3, offered: 2 }] }),
    [
      { ...cider, quantity: 2 },
      { ...cider, quantity: 3, gift: true },
    ],
  );
  expect(articles.map(({ ordered, delivered, gift }) => [ordered, delivered, gift])).toEqual([
    [2, 1, undefined],
    [3, 2, true],
  ]);
});
