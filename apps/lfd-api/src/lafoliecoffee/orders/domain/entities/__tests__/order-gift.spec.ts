import { InvalidOrderLineError } from "../../errors/order-errors.js";
import { GiftArticleAlreadyOrderedError } from "../../errors/order-gift-errors.js";
import type { OrderGiftLine } from "../../value-objects/gift-line.js";
import type { OrderLineInput } from "../../value-objects/order-line.js";
import { Order } from "../order.js";
import { placed } from "../../../revision/domain/entities/__tests__/revisable-order.fixture.js";
import { draftFrom, type DraftSpec } from "./priced-input.fixture.js";

/**
 * Le cadeau d'une commande, à part ou parmi les lignes
 * (`documentation/promotions/plan-une-seule-bouteille.md`, § 3) : jamais aux deux
 * endroits, et jamais dans un montant.
 */

const CIDER: OrderLineInput = {
  sku: "CID",
  productName: "Cidre doux",
  unitPriceMillicents: 667_000,
  vatRate: 20,
  saleUnit: "piece",
  quantity: 2,
};
const WRITTEN: OrderGiftLine = {
  offerId: "offer_1",
  sku: "CID",
  productName: "Cidre doux",
  vatRate: 20,
  quantity: 3,
  allergens: null,
  productId: null,
  categoryId: null,
  madeToOrder: null,
};
const APART: OrderGiftLine = {
  ...WRITTEN,
  value: { millicents: 667_000, ttcCents: null },
  apart: true,
};

const SPEC: DraftSpec = {
  companyId: "co_1",
  billedCompanyId: "co_1",
  principal: null,
  placedByStaffId: null,
  buyerKind: "registered",
  agreed: {
    window: { value: null, source: "default" },
    contact: { value: null, source: "default" },
    signatureRequired: { value: false, source: "default" },
  },
  placedByUserId: "usr_1",
  fulfillment: {
    method: "pickup",
    deliveryZoneId: null,
    deliveryAddress: null,
    deliveryAddressId: null,
    pickupAddress: placed().fulfillment.pickupAddress,
  },
  requestedDeliveryDate: null,
  note: "",
  catalogVersionId: null,
  lines: [CIDER],
  voucher: null,
  salesTerms: { document: "salesTermsPro", revision: null, fileId: null },
  locale: null,
};

function stateWith(gift: OrderGiftLine | null, lines: readonly OrderLineInput[] = [CIDER]) {
  const order = Order.draft(draftFrom({ ...SPEC, lines: [...lines] }));
  if (gift !== null) {
    order.addGift(gift);
  }
  order.deferPayment();
  return order.toPersistence();
}

it("🔴 à part, offre un article payé : 2 payés d'un côté, 3 offerts de l'autre, aucun montant ne bouge", () => {
  const { lines, gift, ...money } = stateWith(APART);
  const { lines: plainLines, ...plain } = stateWith(null);

  expect(lines).toEqual(plainLines);
  expect(gift).toEqual(APART);
  expect(money).toEqual(plain);
  expect(plain).not.toHaveProperty("gift");
});

it("parmi les lignes, il s'y écrit marqué, et nulle part ailleurs", () => {
  const state = stateWith(WRITTEN, [{ ...CIDER, sku: "GAL" }]);
  expect(state.lines.map((line) => [line.sku, line.giftOfferId])).toEqual([
    ["GAL", undefined],
    ["CID", "offer_1"],
  ]);
  expect(state).not.toHaveProperty("gift");
});

it("parmi les lignes, un article déjà commandé le refuse : la commande n'en a qu'une ligne", () => {
  expect(() => stateWith(WRITTEN)).toThrow(GiftArticleAlreadyOrderedError);
});

it("à part, un article payé au poids le refuse : des grammes et des pièces ne s'additionnent pas", () => {
  expect(() => stateWith(APART, [{ ...CIDER, saleUnit: "weight", quantity: 500 }])).toThrow(
    GiftArticleAlreadyOrderedError,
  );
});

it.each([0, -1, 1.5])("refuse %d pièces, où qu'il soit rangé", (quantity) => {
  expect(() => stateWith({ ...APART, quantity })).toThrow(InvalidOrderLineError);
});
