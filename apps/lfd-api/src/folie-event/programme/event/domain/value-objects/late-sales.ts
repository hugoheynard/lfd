/** Ce que l'équipe saisit. Un champ absent garde la valeur en place. */
export interface LateSalesInput {
  readonly sellsAfterStart?: boolean | undefined;
}

/**
 * **Peut-on venir en cours de route ?** Un cours de sport, non : ses billets s'arrêtent au
 * début. Une soirée, oui : ils s'arrêtent à la fin. La fenêtre de chaque tarif compte en plus.
 */
export interface LateSales {
  readonly sellsAfterStart: boolean;
}

export const NO_LATE_SALES: LateSales = { sellsAfterStart: false };

export function checkedLateSales({ sellsAfterStart }: LateSalesInput, held: LateSales): LateSales {
  return { sellsAfterStart: sellsAfterStart ?? held.sellsAfterStart };
}

/** L'instant où plus aucun billet ne se prend à cette séance. */
export function salesEndAt(
  { sellsAfterStart }: LateSales,
  session: { readonly startsAt: Date; readonly endsAt: Date },
): Date {
  return sellsAfterStart ? session.endsAt : session.startsAt;
}
