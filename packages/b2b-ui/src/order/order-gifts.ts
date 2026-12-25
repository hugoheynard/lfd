import type { CustomerOrderLineView, OrderGiftView, QuotedGiftView } from '@lfd/contracts';

/** Ce qu'une ligne de commande ou de devis dit de son cadeau : `true`, ou rien. */
interface MaybeGift {
  readonly gift?: true;
}

type GiftIdentity = Pick<QuotedGiftView, 'sku' | 'productName' | 'quantity'>;

/**
 * **Les lignes que le client paie**, sans celle qu'une offre cadeau a ajoutée
 * (`documentation/promotions/plan-une-seule-bouteille.md`, U4). Ce qui se modifie, se
 * recopie ou s'explique par un prix part de là : une ligne offerte renvoyée au
 * serveur deviendrait un achat.
 */
export function paidLinesOf<T extends object>(lines: readonly (T & MaybeGift)[]): readonly T[] {
  return lines.filter((line) => line.gift !== true);
}

/**
 * **Le cadeau d'une commande ou de son devis.** `gifts` et la ligne marquée disent les
 * MÊMES pièces : l'un ou l'autre, jamais les deux. La ligne ne se lit que faute de
 * `gifts`, d'un serveur qui ne le sert pas.
 */
export function orderGiftsOf(source: {
  readonly lines: readonly (GiftIdentity & MaybeGift)[];
  readonly gifts?: readonly GiftIdentity[] | undefined;
}): readonly GiftIdentity[] {
  return source.gifts ?? source.lines.filter((line) => line.gift === true);
}

/**
 * **Toutes les lignes à montrer**, l'offerte marquée. Celle du serveur se montre telle
 * quelle ; servie dans `gifts` seulement, elle ferme la liste, à 0 €.
 */
export function linesWithGiftsOf(order: {
  readonly lines: readonly CustomerOrderLineView[];
  readonly gifts?: readonly OrderGiftView[] | undefined;
}): readonly CustomerOrderLineView[] {
  return order.lines.some((line) => line.gift === true)
    ? order.lines
    : [...order.lines, ...(order.gifts ?? []).map(offeredLineOf)];
}

function offeredLineOf(gift: OrderGiftView): CustomerOrderLineView {
  return {
    sku: gift.sku,
    productName: gift.productName,
    unitPriceMillicents: 0,
    vatRate: gift.vatRate,
    quantity: gift.quantity,
    saleUnit: 'piece',
    lineTotalCents: 0,
    pricing: null,
    allergens: gift.allergens,
    gift: true,
  };
}

/** La clé d'une ligne : un article payé ET offert en a deux, que sa référence confondrait. */
export function articleKeyOf(line: { readonly sku: string } & MaybeGift): string {
  return line.gift === true ? `${line.sku}:gift` : line.sku;
}

/** Les articles payés ET offerts d'une commande : les seuls dont la part offerte se dit. */
export function mixedSkusOf(
  lines: readonly ({ readonly sku: string } & MaybeGift)[],
): ReadonlySet<string> {
  const paid = new Set(lines.filter((line) => line.gift !== true).map((line) => line.sku));
  return new Set(
    lines.filter((line) => line.gift === true && paid.has(line.sku)).map((line) => line.sku),
  );
}

/** « dont 3 offerts », après une quantité qui les compte ; « dont aucun offert » à zéro. */
export function offeredShareLabel(offered: number): string {
  if (offered === 0) {
    return 'dont aucun offert';
  }
  return `dont ${String(offered)} offert${offered > 1 ? 's' : ''}`;
}
