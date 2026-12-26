import { Prisma } from "../../../platform/database/client/client.js";
import type { OrderGiftLine } from "../domain/value-objects/gift-line.js";
import { allergensJson } from "./order-json.js";
import { parseAllergens } from "./order-line-row.js";

/**
 * **Le cadeau rangé à part, en base** (`order_gifts`,
 * `documentation/promotions/plan-une-seule-bouteille.md`, U1) — un seul endroit pour
 * le lire et l'écrire.
 */

/** Tout ce que la commande garde de son cadeau : ce que relit une révision. */
export const ORDER_GIFT_SELECT = {
  select: {
    offerId: true,
    sku: true,
    productNameSnapshot: true,
    vatRate: true,
    quantity: true,
    allergens: true,
    productId: true,
    categoryId: true,
    madeToOrder: true,
    valueMillicents: true,
    valueTtcCents: true,
  },
} as const;

/** La forme que Prisma rend pour {@link ORDER_GIFT_SELECT}. */
export interface OrderGiftRow {
  readonly offerId: string;
  readonly sku: string;
  readonly productNameSnapshot: string;
  readonly vatRate: { toNumber(): number };
  readonly quantity: number;
  readonly allergens: Prisma.JsonValue | null;
  readonly productId: string | null;
  readonly categoryId: string | null;
  readonly madeToOrder: boolean | null;
  readonly valueMillicents: number | null;
  readonly valueTtcCents: number | null;
}

/** Ligne → cadeau, marqué « à part » : c'est là qu'une révision le réécrira. */
export function giftOfRow(row: OrderGiftRow | null): OrderGiftLine | null {
  if (row === null) {
    return null;
  }
  const { valueMillicents: millicents, valueTtcCents: ttcCents } = row;
  return {
    offerId: row.offerId,
    sku: row.sku,
    productName: row.productNameSnapshot,
    vatRate: row.vatRate.toNumber(),
    quantity: row.quantity,
    allergens: parseAllergens(row.allergens),
    productId: row.productId,
    categoryId: row.categoryId,
    madeToOrder: row.madeToOrder,
    apart: true,
    ...(millicents === null && ttcCents === null ? {} : { value: { millicents, ttcCents } }),
  };
}

/** Cadeau → ligne. La valeur s'écrit telle que figée, `null` compris. */
export function giftDataOf(gift: OrderGiftLine): Prisma.OrderGiftCreateWithoutOrderInput {
  return {
    offerId: gift.offerId,
    sku: gift.sku,
    productNameSnapshot: gift.productName,
    vatRate: gift.vatRate,
    quantity: gift.quantity,
    allergens: gift.allergens === null ? Prisma.DbNull : allergensJson(gift.allergens),
    productId: gift.productId,
    categoryId: gift.categoryId,
    madeToOrder: gift.madeToOrder,
    valueMillicents: gift.value?.millicents ?? null,
    valueTtcCents: gift.value?.ttcCents ?? null,
  };
}

/** Ce que la préparation lit du cadeau rangé à part : aucun montant. */
export const PREPARED_GIFT_SELECT = {
  select: { sku: true, productNameSnapshot: true, quantity: true, madeToOrder: true },
} as const;

/** La forme que Prisma rend pour {@link PREPARED_GIFT_SELECT}. */
export interface PreparedGiftRow {
  readonly sku: string;
  readonly productNameSnapshot: string;
  readonly quantity: number;
  readonly madeToOrder: boolean | null;
}

/** Le cadeau sous la forme d'une ligne de commande, pour `preparedLinesOf`. */
export function preparedGiftOf(gift: PreparedGiftRow | null) {
  // À la pièce, sans option : une offre ne donne rien d'autre.
  return gift === null ? null : { ...gift, saleUnit: "piece", options: [] };
}
