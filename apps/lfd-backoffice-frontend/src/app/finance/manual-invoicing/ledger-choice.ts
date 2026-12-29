import {
  OUTSIDE_LEDGER_ACTIVITY_ID,
  UNCLASSIFIED_ACTIVITY_ID,
  type AccountingActivityView,
} from '@lfd/backoffice-contracts';
import type { FoldSelectOption } from 'fold-ng';

/**
 * **Le choix comptable d'une pièce libre**
 * (`plan-articles-de-la-facture-libre.md`, § 2.10) : à ranger plus tard, une
 * activité, ou hors circuits.
 */
export function ledgerChoiceOptions(
  activities: readonly AccountingActivityView[],
): readonly FoldSelectOption<string>[] {
  return [
    { value: UNCLASSIFIED_ACTIVITY_ID, label: 'À ranger plus tard' },
    ...activities
      .filter(({ id }) => id !== UNCLASSIFIED_ACTIVITY_ID && id !== OUTSIDE_LEDGER_ACTIVITY_ID)
      .map(({ id, name }) => ({ value: id, label: `Dans l’export : ${name}` })),
    { value: OUTSIDE_LEDGER_ACTIVITY_ID, label: 'Hors circuits : ni export, ni prélèvement' },
  ];
}

/** Ce que le choix entraîne, en une phrase. */
export function ledgerChoiceHint(activityId: string): string {
  switch (activityId) {
    case UNCLASSIFIED_ACTIVITY_ID:
      return 'L’export comptable la garde de côté, elle seule, tant qu’elle n’est pas rangée.';
    case OUTSIDE_LEDGER_ACTIVITY_ID:
      return 'Elle garde son numéro, mais ne part jamais dans l’export ni en prélèvement : à transmettre au cabinet à part.';
    default:
      return 'Elle part dans le prochain export, sur les comptes de cette activité.';
  }
}

/** L'activité qui borne les taux et les articles ; `null` : aucune. */
export function narrowingActivityOf(activityId: string): string | null {
  return activityId === UNCLASSIFIED_ACTIVITY_ID || activityId === OUTSIDE_LEDGER_ACTIVITY_ID
    ? null
    : activityId;
}
