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
