import { InvalidOrderLineError } from "../../errors/order-errors.js";
import { giftLineIn, giftSnapshotOf, withoutGifts, type OrderGiftLine } from "../gift-line.js";
import { OrderLine } from "../order-line.js";

const CIDER: OrderGiftLine = {
  offerId: "offer_1",
  sku: "CID-1",
  productName: "Cidre",
  vatRate: 20,
  quantity: 3,
  allergens: null,
  productId: "prod_1",
  categoryId: "cat_1",
  madeToOrder: false,
};

const GALETTE = OrderLine.create(
  {
    sku: "GAL-1",
    productName: "Galette",
    unitPriceMillicents: 2_000_000,
    vatRate: 5.5,
    quantity: 3,
    saleUnit: "piece",
  },
  "public",
).toSnapshot();

describe("la ligne offerte", () => {
  it("ne vaut rien, hors taxe comme taxe comprise ; un pro n'a pas de TTC scellé", () => {
    expect(giftSnapshotOf(CIDER, "public")).toMatchObject({
      giftOfferId: "offer_1",
      quantity: 3,
      unitPriceMillicents: 0,
      lineTotalCents: 0,
      unitPriceTtcCents: 0,
      lineTotalTtcCents: 0,
      pricing: null,
    });
    expect(giftSnapshotOf(CIDER, "pro").lineTotalTtcCents).toBeNull();
  });

  it("se relit parmi les lignes figées, et s'en retire", () => {
    const lines = [GALETTE, giftSnapshotOf(CIDER, "public")];

    expect(giftLineIn(lines)).toEqual(CIDER);
    expect(withoutGifts(lines)).toEqual([GALETTE]);
    expect(giftLineIn([GALETTE])).toBeNull();
  });

  it("refuse une quantité nulle ou fractionnaire", () => {
    for (const quantity of [0, -1, 1.5]) {
      expect(() => giftSnapshotOf({ ...CIDER, quantity }, "public")).toThrow(InvalidOrderLineError);
    }
  });
});
