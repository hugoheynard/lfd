import type { FrozenInvoiceLine, FrozenInvoiceOrder } from "./invoice-dossier.types.js";

/**
 * **La ligne du cadeau de commande sur la facture**
 * (`documentation/promotions/plan-une-seule-bouteille.md`, U7) — pur.
 *
 * Elle vaut 0 €, toujours. Quand la commande a figé ce qu'une pièce aurait coûté,
 * cette valeur est le prix brut et le rabais est entier : « Remise 100 % : Offert ».
 * Sinon la ligne dit « Offert » en note, sans prix d'origine.
 */

/** Le mot du papier. Un geste commercial dit « Geste commercial offert ». */
export const GIFT_LINE_LABEL = "Offert";

/** Ce que la facture lit d'un cadeau remis. */
export interface InvoicedGift {
  readonly sku: string;
  readonly productName: string;
  /** Le `Decimal` lu tel quel, comme sur toute ligne figée. */
  readonly vatRate: string;
  /** Des pièces : une offre ne donne rien au poids. */
  readonly quantity: number;
  /** HT, en millicentimes ; `null` : pas enregistrée. */
  readonly valueMillicents: number | null;
  /** `AAAA-MM-JJ` — le jour d'un reste livré à un autre jour ; absent : celui du bon. */
  readonly deliveryDate?: string | undefined;
}

export function giftInvoiceLineOf(gift: InvoicedGift): FrozenInvoiceLine {
  const { valueMillicents, deliveryDate } = gift;
  return {
    sku: gift.sku,
    productNameSnapshot: gift.productName,
    unitPriceMillicents: 0,
    vatRate: gift.vatRate,
    quantity: gift.quantity,
    saleUnit: "piece",
    lineTotalCents: 0,
    gift: true,
    ...(valueMillicents === null
      ? {}
      : {
          priceDiscount: { grossUnitPriceMillicents: valueMillicents, labels: [GIFT_LINE_LABEL] },
        }),
    ...(deliveryDate === undefined ? {} : { deliveryDate }),
  };
}

/** Le bon sans son cadeau : ce qu'il compte, sans ce qu'il offre. */
export function withoutGiftLines(order: FrozenInvoiceOrder): FrozenInvoiceOrder {
  return order.lines.some(isGift) ? { ...order, lines: order.lines.filter(isPaid) } : order;
}

function isGift(line: FrozenInvoiceLine): boolean {
  return line.gift === true;
}

function isPaid(line: FrozenInvoiceLine): boolean {
  return !isGift(line);
}
