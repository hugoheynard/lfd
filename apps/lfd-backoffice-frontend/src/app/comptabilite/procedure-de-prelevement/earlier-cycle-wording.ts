import type { CollectionLineEarlierCycleView } from '@lfd/backoffice-contracts';

/** Le badge d'une ligne de lot qui reprend une somme d'un cycle passé (Hugo, 2026-12-15). */
export const EARLIER_CYCLE_BADGE = 'Autre cycle';

/**
 * D'où vient la somme reprise : la période de sa facture, ou des commandes
 * sans facture — que le pointage ne montre pas, à vérifier avant le dépôt.
 * `null` : la ligne est de ce cycle, ou l'API ne le dit pas encore.
 */
export function earlierCycleSentence(
  earlier: CollectionLineEarlierCycleView | null | undefined,
): string | null {
  if (earlier === null || earlier === undefined) {
    return null;
  }
  if (earlier.invoicePeriodLabels.length > 0) {
    return `Facture ${earlier.invoicePeriodLabels.join(', ')}`;
  }
  const count = earlier.uninvoicedOrderCount;
  return count > 1
    ? `${String(count)} commandes d’un cycle passé, sans facture`
    : '1 commande d’un cycle passé, sans facture';
}
