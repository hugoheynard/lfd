import {
  OUTSIDE_LEDGER_ACTIVITY_ID,
  UNCLASSIFIED_ACTIVITY_ID,
  type AccountingActivityView,
} from '@lfd/backoffice-contracts';
import type { FoldSelectOption } from 'fold-ng';

/**
 * **Le choix comptable d'une pièce libre**
 * (`plan-articles-de-la-facture-libre.md`, § 2.10) : à ranger plus tard, dans
 * l'export sous une activité, ou hors circuits.
 */
export type LedgerSide = 'later' | 'export' | 'outside';

export function ledgerSideOf(activityId: string): LedgerSide {
  switch (activityId) {
    case UNCLASSIFIED_ACTIVITY_ID:
      return 'later';
    case OUTSIDE_LEDGER_ACTIVITY_ID:
      return 'outside';
    default:
      return 'export';
  }
}

/** Les activités de vente : sans « À ranger » ni « Hors circuits », qui ont leur carte. */
export function salesActivityOptions(
  activities: readonly AccountingActivityView[],
): readonly FoldSelectOption<string>[] {
  return activities
    .filter(({ id }) => ledgerSideOf(id) === 'export')
    .map(({ id, name }) => ({ value: id, label: name }));
}

/** L'activité qui borne les taux et les articles ; `null` : aucune. */
export function narrowingActivityOf(activityId: string): string | null {
  return ledgerSideOf(activityId) === 'export' ? activityId : null;
}
