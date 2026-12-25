import type { OrderClientele, OrderLineAllergens } from "@lfd/contracts";

import { InvalidOrderLineError } from "../errors/order-errors.js";
import type { OrderLineSnapshot } from "./order-line.js";

/**
 * **La ligne offerte d'une commande**, sans prix : elle n'en a pas
 * (`documentation/promotions/plan-cadeaux-de-commande.md`, C3).
 *
 * L'agrégat la tient À PART de ses lignes chiffrées : remise, TVA, port, seuils et
 * points de fidélité ne peuvent pas la voir. Elle ne rejoint les autres qu'à
 * l'écriture ({@link giftSnapshotOf}).
 */
export interface OrderGiftLine {
  /** L'offre qui l'a ajoutée (`order_gift_offers.id`), opaque pour la commande. */
  readonly offerId: string;
  readonly sku: string;
  readonly productName: string;
  /** Le taux de l'article, figé pour mémoire : il ne taxe rien. */
  readonly vatRate: number;
  /** Des pièces : une offre ne donne rien au poids. */
  readonly quantity: number;
  /** Un cadeau se mange aussi : ce qui est déclaré se fige comme sur toute ligne. */
  readonly allergens: OrderLineAllergens | null;
  readonly productId: string | null;
  readonly categoryId: string | null;
  readonly madeToOrder: boolean | null;
}

/** Ce qui dit qu'une ligne est offerte. */
type MarkedLine = Pick<OrderLineSnapshot, "giftOfferId">;

/** La ligne que l'offre a ajoutée — jamais une ligne que le client a demandée. */
export function isGiftLine(line: MarkedLine): boolean {
  return line.giftOfferId !== undefined;
}

/** Les lignes que le client a demandées : tout ce qui se chiffre. */
export function withoutGifts<T extends MarkedLine>(lines: readonly T[]): readonly T[] {
  return lines.filter((line) => !isGiftLine(line));
}

/** La ligne offerte relue parmi des lignes figées, ou `null`. */
export function giftLineIn(lines: readonly OrderLineSnapshot[]): OrderGiftLine | null {
  for (const line of lines) {
    if (line.giftOfferId !== undefined) {
      return {
        offerId: line.giftOfferId,
        sku: line.sku,
        productName: line.productName,
        vatRate: line.vatRate,
        quantity: line.quantity,
        allergens: line.allergens,
        productId: line.productId,
        categoryId: line.categoryId,
        madeToOrder: line.madeToOrder,
      };
    }
  }
  return null;
}

/**
 * La ligne telle qu'elle s'écrit : 0 € hors taxe, et taxe comprise pour un
 * particulier. Sans trace de prix — aucun étage n'a joué, et rien n'est à expliquer.
 *
 * @throws {InvalidOrderLineError} une quantité qui n'est pas un entier positif.
 */
export function giftSnapshotOf(gift: OrderGiftLine, clientele: OrderClientele): OrderLineSnapshot {
  if (!Number.isInteger(gift.quantity) || gift.quantity <= 0) {
    throw new InvalidOrderLineError(
      gift.sku,
      "quantité offerte entière strictement positive attendue",
    );
  }
  const sealed = clientele === "public" ? 0 : null;
  const { offerId, ...article } = gift;
  return {
    ...article,
    giftOfferId: offerId,
    saleUnit: "piece",
    unitPriceMillicents: 0,
    lineTotalCents: 0,
    unitPriceTtcCents: sealed,
    lineTotalTtcCents: sealed,
    pricing: null,
    // « Exclue » ferait dire à la commande que sa remise ne porte pas sur tout.
    pickupDiscountEligible: true,
    optionChoices: [],
  };
}
