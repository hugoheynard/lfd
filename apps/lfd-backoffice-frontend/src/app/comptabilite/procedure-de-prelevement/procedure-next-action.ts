import type { CollectionProcedureRowView } from '@lfd/backoffice-contracts';

import { day } from '../invoice-dossier-format';
import {
  deadlineMissed,
  hasInvoicesToIssue,
  nothingToCollect,
  procedureRowTitle,
} from './procedure-list-wording';

/**
 * **Ce qu'il faut faire maintenant**, en tête de la table des procédures :
 * la ligne la plus urgente et son geste, pour ne pas avoir à lire huit
 * colonnes. Rien n'y est décidé : l'étape, la limite et la phase viennent du
 * serveur ; on choisit seulement laquelle dire d'abord.
 */
export interface ProcedureNextAction {
  /** La ligne à ouvrir ; `null` quand il n'y a rien à faire. */
  readonly row: CollectionProcedureRowView | null;
  readonly text: string;
  readonly tone: 'alert' | 'warning' | 'neutral';
}

/** Le geste de l'étape en cours ; `null` quand l'étape attend la banque. */
function gestureOf(row: CollectionProcedureRowView): string | null {
  switch (row.stage) {
    case 'accounts':
      return 'Exporter les comptes à la banque';
    case 'mandates':
      return 'Importer les mandats à la banque';
    case 'invoices':
      return 'Émettre les factures';
    case 'file':
      if (row.signatureToAttest) {
        return 'Attester la remise signée';
      }
      return row.deposited
        ? null
        : row.batches.length === 0
          ? 'Préparer le fichier'
          : 'Déposer le fichier';
    case 'returns':
      return row.warnings.some((warning) => warning.code === 'pending_returns')
        ? 'Traiter les retours de la banque'
        : null;
    case 'closed':
      return null;
  }
}

/** « avant le … à … », ou rien si la limite ne compte plus (fichier déposé) ou n'est pas réglée. */
function deadlineSuffix(row: CollectionProcedureRowView): string {
  const deadline = row.depositDeadline;
  if (deadline === null || row.deposited) {
    return '';
  }
  return ` avant le ${day(deadline.day)} à ${deadline.time}`;
}

/** Le rang d'urgence : limite la plus proche d'abord, sans limite ensuite. */
function urgency(row: CollectionProcedureRowView): string {
  const deadline = row.depositDeadline;
  return deadline === null ? '9999-12-31T23:59' : `${deadline.day}T${deadline.time}`;
}

/** La clôture à venir la plus proche, ou `null`. */
export function nextClosureOf(
  rows: readonly CollectionProcedureRowView[],
): CollectionProcedureRowView | null {
  const upcoming = rows.filter((row) => row.phase === 'upcoming');
  return upcoming.sort((a, b) => a.closureDay.localeCompare(b.closureDay))[0] ?? null;
}

/**
 * La ligne à traiter d'abord : une clôture manquée, sinon des factures pas
 * encore émises (rien ne se prélève sans elles), sinon la procédure
 * ouverte dont la limite est la plus proche et qui attend un geste de nous.
 */
export function nextActionOf(rows: readonly CollectionProcedureRowView[]): ProcedureNextAction {
  const missed = rows.find((row) => row.phase === 'missed');
  if (missed !== undefined) {
    return {
      row: missed,
      text: `${procedureRowTitle(missed)} n’a jamais été préparée : préparer la dernière clôture, qui reprend ses commandes.`,
      tone: 'alert',
    };
  }
  const unissued = rows.find(hasInvoicesToIssue);
  if (unissued !== undefined) {
    const count = unissued.invoicesToIssue ?? 0;
    return {
      row: unissued,
      text: `Émettre ${count === 1 ? 'la facture' : `les ${String(count)} factures`} — ${procedureRowTitle(unissued)}.`,
      tone: 'warning',
    };
  }
  const actionable = rows
    .filter((row) => row.phase === 'open' && !nothingToCollect(row) && gestureOf(row) !== null)
    .sort((a, b) => urgency(a).localeCompare(urgency(b)));
  const first = actionable[0];
  if (first !== undefined) {
    const late = deadlineMissed(first);
    const lateNote = late ? ' — la limite est dépassée' : '';
    return {
      row: first,
      text: `${gestureOf(first) ?? ''}${deadlineSuffix(first)} — ${procedureRowTitle(first)}${lateNote}.`,
      tone: late ? 'alert' : 'warning',
    };
  }
  const next = nextClosureOf(rows)?.closureDay ?? null;
  return {
    row: null,
    text:
      next === null
        ? 'Rien à faire pour l’instant.'
        : `Rien à faire pour l’instant. Prochaine clôture le ${day(next)}.`,
    tone: 'neutral',
  };
}
