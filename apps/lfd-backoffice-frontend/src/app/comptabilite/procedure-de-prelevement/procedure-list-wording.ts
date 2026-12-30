import type {
  CollectionProcedureRowView,
  CollectionProcedureStageView,
  CollectionProcedureWarningView,
} from '@lfd/backoffice-contracts';
import type { FoldBadgeVariant, FoldTableTone } from 'fold-ng';

import { day } from '../invoice-dossier-format';
import { periodsTitle } from './procedure-wording';

/**
 * Les mots de la **table des procédures de prélèvement** (plan
 * `plan-page-procedure-de-prelevement.md`, § 11). Rien n'y est calculé : la
 * phase, l'étape et les avertissements viennent du serveur ; on les dit.
 */

/** La table de toutes les clôtures, l'onglet « Clôtures ». */
export const CLOSURES_ROUTE = '/comptabilite/clotures';

/** L'arrivée de la page ; le détail d'une procédure est sous `/<id>`. */
export const PROCEDURE_LIST_ROUTE = '/comptabilite/procedure-de-prelevement';

const STAGE_LABELS: Readonly<Record<CollectionProcedureStageView, string>> = {
  accounts: '1 Comptes',
  mandates: '2 Mandats',
  invoices: '3 Factures',
  file: '4 Fichier de prélèvement',
  returns: '5 Retours de la banque',
  closed: 'Close',
};

/** La clôture est passée, et des factures n'en sont pas parties. */
export function hasInvoicesToIssue(row: CollectionProcedureRowView): boolean {
  return row.phase === 'open' && (row.invoicesToIssue ?? 0) > 0;
}

/**
 * Une clôture ouverte, sans lot vivant, ni commande, ni facture libre : il n'y a rien à
 * prélever, donc ni fichier à préparer ni limite à tenir.
 */
export function nothingToCollect(row: CollectionProcedureRowView): boolean {
  return (
    row.phase === 'open' &&
    row.orderCount === 0 &&
    (row.manualInvoiceCount ?? 0) === 0 &&
    !hasInvoicesToIssue(row) &&
    row.batches.every(
      (batch) => batch.status === 'cancelled' || batch.status === 'rejected_by_bank',
    )
  );
}

/** « 1 facture à émettre ». */
function invoicesToIssueLabel(count: number): string {
  return count === 1 ? '1 facture à émettre' : `${String(count)} factures à émettre`;
}

/**
 * L'étape, « Manquée » pour une clôture jamais préparée, « Rien à prélever »
 * pour une période sans commande, « à venir » avant la clôture, et « déposé ·
 * signature à attester » quand l'onglet 3 n'attend plus que la remise signée
 * cochée (P3, 2026-10-24).
 */
export function stageLabel(row: CollectionProcedureRowView): string {
  if (row.phase === 'missed') {
    return 'Manquée';
  }
  if (nothingToCollect(row)) {
    return 'Rien à prélever';
  }
  // Avant toute étape bancaire : sans facture, il n'y a rien à prélever.
  if (hasInvoicesToIssue(row)) {
    return invoicesToIssueLabel(row.invoicesToIssue ?? 0);
  }
  const label = STAGE_LABELS[row.stage];
  if (row.phase === 'upcoming') {
    return `${label} · à venir`;
  }
  return row.stage === 'file' && row.signatureToAttest
    ? `${label} · déposé · signature à attester`
    : label;
}

/** Le ton du badge d'étape : manquée, à faire, à venir, close. */
export function stageVariant(row: CollectionProcedureRowView): FoldBadgeVariant {
  if (row.phase === 'missed') {
    return 'alert';
  }
  if (row.phase === 'closed') {
    return 'success';
  }
  return row.phase === 'upcoming' || nothingToCollect(row) ? 'neutral' : 'accent';
}

/**
 * Le fichier d'un lot de la ligne a été rejeté par la banque, et aucun lot
 * vivant ne l'a remplacé : la ligne invite à préparer de nouveau.
 */
export function rejectedByBankLabel(row: CollectionProcedureRowView): string | null {
  const rejected = row.batches.some((batch) => batch.status === 'rejected_by_bank');
  const live = row.batches.some(
    (batch) => batch.status === 'constituted' || batch.status === 'deposited',
  );
  return rejected && !live ? 'Rejeté par la banque — préparer de nouveau' : null;
}

/** « Mensuel · période du 1er au 31 octobre 2026 » — comme le titre du détail (`periodsTitle`). */
export function procedureRowTitle(row: CollectionProcedureRowView): string {
  return periodsTitle(row.periods, row.modes, row.periodLabel);
}

/**
 * « déposer avant le 12 nov. 2026 à 13:45 », la limite à régler, ou rien
 * quand il n'y a rien à déposer (période vide, procédure close).
 */
export function rowDeadlineLabel(row: CollectionProcedureRowView): string | null {
  if (nothingToCollect(row) || row.phase === 'closed') {
    return null;
  }
  const deadline = row.depositDeadline;
  return deadline === null
    ? 'limite de dépôt non réglée'
    : `déposer avant le ${day(deadline.day)} à ${deadline.time}`;
}

/** « clos le 1 déc. 2026 » — les factures de la période sont émises la veille. */
export function rowClosureLabel(row: CollectionProcedureRowView): string {
  return `clos le ${day(row.closureDay)}`;
}

/** « prélevé le 4 déc. 2026 », ou rien sans échéance (période vide, lot d'avant l'échéance figée). */
export function rowCollectionLabel(row: CollectionProcedureRowView): string | null {
  return row.collectionDay === null || nothingToCollect(row)
    ? null
    : `prélevé le ${day(row.collectionDay)}`;
}

/** La limite est dépassée sans dépôt : la cellule se dit en rouge. */
export function deadlineMissed(row: CollectionProcedureRowView): boolean {
  return row.warnings.some((warning) => warning.code === 'deadline_passed');
}

/** La ligne entière prend le ton de son avertissement le plus grave. */
export function rowTone(row: CollectionProcedureRowView): FoldTableTone {
  if (row.phase === 'missed' || deadlineMissed(row)) {
    return 'alert';
  }
  return row.warnings.length > 0 ? 'warning' : null;
}

function plural(count: number, one: string, many: string): string {
  return `${String(count)} ${count > 1 ? many : one}`;
}

/**
 * Les avertissements que la colonne montre : la limite dépassée se dit déjà
 * en rouge dans la date, elle n'y revient pas en badge.
 */
export function shownWarnings(
  row: CollectionProcedureRowView,
): readonly CollectionProcedureWarningView[] {
  return row.warnings.filter((warning) => warning.code !== 'deadline_passed');
}

/** Un avertissement en quelques mots. */
export function warningText(warning: CollectionProcedureWarningView): string {
  const count = warning.count ?? 0;
  switch (warning.code) {
    case 'deadline_passed':
      return 'Limite de dépôt dépassée';
    case 'deadline_not_set':
      return 'Limite de dépôt non réglée';
    case 'tight_deposit_margin':
      return count === 0
        ? 'Aucun jour ouvré avant la limite'
        : `${plural(count, 'jour ouvré', 'jours ouvrés')} avant la limite`;
    case 'accounts_to_export':
      return plural(count, 'compte à exporter', 'comptes à exporter');
    case 'mandates_to_export':
      return plural(count, 'mandat non importé', 'mandats non importés');
    case 'unmandated_debtors':
      return plural(count, 'débiteur sans mandat', 'débiteurs sans mandat');
    case 'pending_returns':
      return plural(count, 'retour en suspens', 'retours en suspens');
    case 'missed_closure':
      return 'Jamais préparée — préparer la dernière clôture, qui la reprend';
  }
}

/** Le ton d'un avertissement : une limite dépassée ou une clôture manquée est une alerte. */
export function warningVariant(warning: CollectionProcedureWarningView): FoldBadgeVariant {
  return warning.code === 'deadline_passed' || warning.code === 'missed_closure'
    ? 'alert'
    : 'warning';
}
