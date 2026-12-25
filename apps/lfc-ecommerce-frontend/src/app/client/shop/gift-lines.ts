/** Ce qu'une ligne de commande ou de devis dit de son cadeau : `true`, ou rien. */
interface MaybeGift {
  readonly gift?: true;
}

/**
 * **Les lignes que le client a demandées** — sans celle qu'une offre cadeau a
 * ajoutée (`documentation/promotions/plan-cadeaux-de-commande.md`, C3). Ce qu'on
 * recommande, modifie ou compte comme acheté part de là.
 */
export function withoutGifts<T extends MaybeGift>(lines: readonly T[]): readonly T[] {
  return lines.filter((line) => line.gift !== true);
}

/** Les lignes offertes : elles se lisent, elles ne se commandent pas. */
export function giftsIn<T extends MaybeGift>(lines: readonly T[]): readonly T[] {
  return lines.filter((line) => line.gift === true);
}

/** Un cadeau de devis : l'article et ses pièces. */
interface QuotedGift {
  readonly sku: string;
  readonly quantity: number;
}

/** Un cadeau de commande, nommé. */
interface OrderedGift extends QuotedGift {
  readonly productName: string;
}

/**
 * **Le cadeau d'un devis de panier** (`documentation/promotions/plan-une-seule-bouteille.md`,
 * U4). `gifts` et la ligne marquée disent les MÊMES pièces : l'un ou l'autre, jamais
 * les deux. La ligne ne se lit que faute de `gifts`, d'un serveur qui ne le sert pas.
 */
export function quotedGiftsOf(quote: {
  readonly lines: readonly (QuotedGift & MaybeGift)[];
  readonly gifts?: readonly QuotedGift[] | undefined;
}): readonly QuotedGift[] {
  return quote.gifts ?? giftsIn(quote.lines);
}

/** Le cadeau d'une commande ou de son devis de modification — cf. {@link quotedGiftsOf}. */
export function orderGiftsOf(order: {
  readonly lines: readonly (OrderedGift & MaybeGift)[];
  readonly gifts?: readonly OrderedGift[] | undefined;
}): readonly OrderedGift[] {
  return order.gifts ?? giftsIn(order.lines);
}
