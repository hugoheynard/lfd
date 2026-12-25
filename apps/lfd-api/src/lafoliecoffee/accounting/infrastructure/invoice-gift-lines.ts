import type { FrozenInvoiceLine } from "../domain/services/invoice-dossier.types.js";
import { giftInvoiceLineOf } from "../domain/services/invoice-gift-line.js";

/**
 * **Le cadeau d'une commande, lu pour sa facture**, sous ses deux formes : à part
 * (`order_gifts`, avec sa valeur), ou parmi les lignes, marqué (`gift_offer_id`),
 * sans valeur enregistrée.
 */
export const INVOICE_GIFT_SELECT = {
  select: {
    sku: true,
    productNameSnapshot: true,
    vatRate: true,
    quantity: true,
    valueMillicents: true,
  },
} as const;

interface Rate {
  toString(): string;
}

interface GiftedRow {
  readonly gift: {
    readonly sku: string;
    readonly productNameSnapshot: string;
    readonly vatRate: Rate;
    readonly quantity: number;
    readonly valueMillicents: number | null;
  } | null;
  readonly lines: readonly {
    readonly sku: string;
    readonly productNameSnapshot: string;
    readonly vatRate: Rate;
    readonly quantity: number;
    readonly giftOfferId: string | null;
  }[];
}

interface NoteLine {
  readonly sku: string;
  readonly productName: string;
  readonly vatRate: Rate;
  readonly quantity: number;
  readonly gift: boolean | null;
}

/** Le cadeau tel que commandé : ce que lit une commande sans bon remis. */
export function orderedGiftLinesOf(row: GiftedRow): readonly FrozenInvoiceLine[] {
  const marked = row.lines
    .filter((line) => line.giftOfferId !== null)
    .map((line) => ({ ...line, valueMillicents: null }));
  return [...marked, ...(row.gift === null ? [] : [row.gift])].map((gift) =>
    giftInvoiceLineOf({
      sku: gift.sku,
      productName: gift.productNameSnapshot,
      vatRate: gift.vatRate.toString(),
      quantity: gift.quantity,
      valueMillicents: gift.valueMillicents,
    }),
  );
}

/** Le cadeau tel que remis : la quantité du bon, la valeur de la commande. */
export function deliveredGiftLineOf(
  row: GiftedRow,
  line: NoteLine,
  deliveryDate: string | undefined,
): FrozenInvoiceLine {
  return giftInvoiceLineOf({
    sku: line.sku,
    productName: line.productName,
    vatRate: line.vatRate.toString(),
    quantity: line.quantity,
    valueMillicents: row.gift?.sku === line.sku ? row.gift.valueMillicents : null,
    deliveryDate,
  });
}

/**
 * La ligne offerte d'un bon se reconnaît à sa marque, jamais à son prix nul ni à son
 * article, qui peut aussi être payé. Un bon d'avant la marque se replie sur les
 * articles que la commande n'a qu'offerts.
 */
export function isDeliveredGift(row: GiftedRow, line: NoteLine): boolean {
  if (line.gift !== null) {
    return line.gift;
  }
  const paid = row.lines.some((one) => one.sku === line.sku && one.giftOfferId === null);
  const offered =
    row.gift?.sku === line.sku ||
    row.lines.some((one) => one.sku === line.sku && one.giftOfferId !== null);
  return offered && !paid;
}
