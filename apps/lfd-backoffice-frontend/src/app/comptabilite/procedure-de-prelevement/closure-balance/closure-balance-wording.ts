import type { ClosureBalanceCaseName, ClosureBalanceCaseView } from '@lfd/backoffice-contracts';
import { COLLECTION_EXCLUSION_REASON_LABELS } from '@lfd/backoffice-contracts';

const CASE_LABELS: Readonly<Record<ClosureBalanceCaseName, string>> = {
  in_collection: 'Au prélèvement',
  transfer_received: 'Virement reçu',
  transfer_expected: 'Virement attendu',
  transfer_overdue: 'Virement en retard',
  settled: 'Réglé autrement',
  not_collectable: 'Pas prélevable',
  rejected: 'Rejeté par la banque — à traiter dans les retours',
  to_check: 'À vérifier — l’outil ne sait pas comment cette facture se règle',
  written_off: 'Passé en perte',
  cancelled: 'Annulé',
  nothing_due: 'Rien à payer',
};

/** Les cases dont l'argent ne rentre pas — les mêmes que `missingCents`, au serveur. */
const MISSING: ReadonlySet<ClosureBalanceCaseName> = new Set([
  'transfer_overdue',
  'not_collectable',
  'rejected',
  'to_check',
  'written_off',
]);

/** « Sans mandat prélevable — faire signer le mandat… », ou le nom de la case. */
export function caseLabel(entry: ClosureBalanceCaseView): string {
  return entry.reason === null
    ? CASE_LABELS[entry.name]
    : COLLECTION_EXCLUSION_REASON_LABELS[entry.reason];
}

export function isMissing(entry: ClosureBalanceCaseView): boolean {
  return MISSING.has(entry.name);
}

/** « 12 factures ». */
export function invoiceCountLabel(count: number): string {
  return `${String(count)} facture${count > 1 ? 's' : ''}`;
}
