import type { OrderClientele, OrderLineAllergens } from "@lfd/contracts";

import { InvalidOrderLineError } from "../errors/order-errors.js";
import type { OrderLineSnapshot } from "./order-line.js";

/**
 * **Ce qu'une pièce offerte aurait coûté**, figé avec la commande : ce que les
 * papiers disent du cadeau, compté nulle part. L'un ne se dérive jamais de l'autre.
 */
export interface OrderGiftValue {
  /** Hors taxe, en millicentimes ; `null` : inconnue. */
  readonly millicents: number | null;
  /** L'étiquette taxe comprise d'un particulier, en centimes ; `null` : un pro, ou inconnue. */
  readonly ttcCents: number | null;
}

/**
 * **La ligne offerte d'une commande**, sans prix : elle n'en a pas
 * (`documentation/promotions/plan-cadeaux-de-commande.md`, C3).
 *
 * L'agrégat la tient À PART de ses lignes chiffrées : remise, TVA, port, seuils et
 * points de fidélité ne peuvent pas la voir.
 *
 * Elle s'écrit sous l'une de deux formes, jamais les deux : à part
 * (`order_gifts`, {@link apart}), ou parmi les lignes, marquée
 * ({@link giftSnapshotOf}). Une commande garde la sienne pour toujours.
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
  /** Absente : une commande dont la valeur n'a pas été figée. */
  readonly value?: OrderGiftValue;
  /** Rangée à part (`order_gifts`) ; absent : parmi les lignes, marquée. */
  readonly apart?: true;
}

/** Une commande et son cadeau, sous l'une ou l'autre forme. */
export interface GiftedOrder {
  readonly lines: readonly OrderLineSnapshot[];
  /** Le cadeau rangé à part ; absent ou `null` : aucun, ou une ligne marquée de `lines`. */
  readonly gift?: OrderGiftLine | null;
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

/** Le cadeau de la commande, où qu'il soit rangé, ou `null`. */
export function giftOf(order: GiftedOrder): OrderGiftLine | null {
  return order.gift ?? giftLineIn(order.lines);
}

/**
 * Les lignes, le cadeau compris et marqué où qu'il soit rangé : ce que servent les
 * vues. Un article payé et offert y a DEUX lignes.
 */
export function withGiftLine(
  { lines, gift = null }: GiftedOrder,
  clientele: OrderClientele,
): readonly OrderLineSnapshot[] {
  return gift === null ? lines : [...lines, giftSnapshotOf(gift, clientele)];
}

/**
 * Toutes les lignes, la part offerte reconnaissable à sa marque : ce que compare
 * une révision. Un article payé et offert y a DEUX entrées.
 */
export function markedLinesOf(
  order: GiftedOrder,
): readonly Pick<OrderLineSnapshot, "sku" | "quantity" | "optionChoices" | "giftOfferId">[] {
  const { lines, gift = null } = order;
  return gift === null
    ? lines
    : [
        ...lines,
        {
          sku: gift.sku,
          quantity: gift.quantity,
          optionChoices: [],
          giftOfferId: gift.offerId,
        },
      ];
}

/**
 * La quantité d'un cadeau se compte en pièces entières, au moins une.
 *
 * @throws {InvalidOrderLineError}
 */
export function ensureGiftQuantity(gift: Pick<OrderGiftLine, "sku" | "quantity">): void {
  if (!Number.isInteger(gift.quantity) || gift.quantity <= 0) {
    throw new InvalidOrderLineError(
      gift.sku,
      "quantité offerte entière strictement positive attendue",
    );
  }
}

/**
 * La ligne marquée, telle qu'elle s'écrit parmi les autres : 0 € hors taxe, et taxe comprise pour un
 * particulier. Sans trace de prix — aucun étage n'a joué, et rien n'est à expliquer.
 *
 * @throws {InvalidOrderLineError} une quantité qui n'est pas un entier positif.
 */
export function giftSnapshotOf(gift: OrderGiftLine, clientele: OrderClientele): OrderLineSnapshot {
  ensureGiftQuantity(gift);
  const sealed = clientele === "public" ? 0 : null;
  return {
    sku: gift.sku,
    productName: gift.productName,
    vatRate: gift.vatRate,
    quantity: gift.quantity,
    allergens: gift.allergens,
    productId: gift.productId,
    categoryId: gift.categoryId,
    madeToOrder: gift.madeToOrder,
    giftOfferId: gift.offerId,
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
