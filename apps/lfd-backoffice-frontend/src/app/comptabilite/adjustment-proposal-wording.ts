/**
 * Les mots de **la validation à deux des rattrapages** (plan
 * `documentation/comptabilite/facturation/plan-pointage-avant-facture.md`,
 * §§ 29, 30 et 32) : la cause d'une annulation constatée, jusqu'où la
 * commande est allée, ce que devient sa marchandise, ce que l'argent fait,
 * et le sort d'une proposition.
 *
 * Rien n'est calculé ici : le régime, les montants, l'étape de l'atelier et
 * le sort arrivent du serveur. Ce fichier ne fait que les DIRE, pour que le
 * dialogue « Constater l'annulation », « À valider » et « Mes propositions »
 * ne puissent pas les dire différemment.
 */

import {
  OBSERVED_CANCELLATION_CAUSE_LABELS,
  OBSERVED_CANCELLATION_CAUSES,
  type AdjustmentProposalStatus,
  type AdjustmentProposalView,
  type DeliveredCorrectionSeenView,
  type DeliveredSupplementSeenView,
  type ObservedCancellationCause,
  type ObservedCancellationPreviewView,
  type ObservedCancellationRegime,
  type ObservedCancellationSeenView,
  type SubstitutionSeenView,
} from '@lfd/contracts';
import type { FoldBadgeVariant, FoldSelectOption } from 'fold-ng';

import { parisMomentLabel } from './handover-adjustment-wording';
import { euros } from './invoice-dossier-format';

/** Les causes, dans l'ordre du contrat, comme la liste du dialogue les propose. */
export const OBSERVED_CANCELLATION_CAUSE_OPTIONS: readonly FoldSelectOption<ObservedCancellationCause>[] =
  OBSERVED_CANCELLATION_CAUSES.map((cause) => ({
    value: cause,
    label: OBSERVED_CANCELLATION_CAUSE_LABELS[cause],
  }));

/** Un aperçu qui dit ce que le geste ferait. */
export type ClosablePreview = Extract<ObservedCancellationPreviewView, { kind: 'closable' }>;

/** Jusqu'où la commande est allée dans les ateliers — lu par le système, jamais déclaré. */
export function workshopStageSentence(preview: ClosablePreview): string {
  switch (preview.workshopStage) {
    case 'not_produced':
      return 'Pas encore produite.';
    case 'produced':
      return 'Produite, pas colisée.';
    case 'packed':
      return preview.packedAt === null
        ? 'Colisée.'
        : `Colisée le ${parisMomentLabel(preview.packedAt)}.`;
  }
}

/** Ce que deviendrait la marchandise si la proposition était validée aujourd'hui (§ 32). */
export const GOODS_SENTENCES: Readonly<Record<ClosablePreview['goods'], string>> = {
  returned_to_stock: 'Elle revient au stock : la réserve du jour la reprend.',
  set_aside:
    'Elle est mise de côté : la réserve d’un jour passé ne sert plus, rien ne revient au stock.',
};

/** Le règlement de la commande, tel que l'auteur l'a vu. */
export const REGIME_LABELS: Readonly<Record<ObservedCancellationRegime, string>> = {
  free: 'Rien à régler',
  due: 'Par carte, pas encore réglée',
  account: 'Au compte',
  paid: 'Payée par carte',
};

/** « Au compte — 42,50 € », et ce que la carte a encaissé quand elle a encaissé. */
export function seenBefore(seen: ObservedCancellationSeenView): string {
  const head = `${REGIME_LABELS[seen.regime]} — ${euros(seen.totalCents)}`;
  return seen.capturedCents > 0
    ? `${head}, ${euros(seen.capturedCents)} encaissés par carte`
    : head;
}

/** Ce que l'annulation fera de l'argent, selon le règlement vu. */
export function seenAfter(seen: ObservedCancellationSeenView): string {
  switch (seen.regime) {
    case 'free':
      return 'Annulée — aucun argent ne bouge.';
    case 'due':
      return 'Annulée — le paiement par carte en attente est clos.';
    case 'account':
      return 'Annulée — la ligne d’encaissement est fermée : ni facturée, ni prélevée.';
    case 'paid':
      return 'Annulée — ce qui reste encaissé par carte est remboursé.';
  }
}

/** Le titre d'un livré corrigé (`plan-pointage-avant-facture.md`, § 33). */
export const DELIVERED_CORRECTION_TITLE = 'Livré corrigé';

/** « Bon remis — 42,50 € » : le montant facturable que l'auteur a vu. */
export function deliveredSeenBefore(seen: DeliveredCorrectionSeenView): string {
  return `Bon remis — ${euros(seen.billableBeforeCents)}`;
}

/** « Bon corrigé — 25,50 € » : ce que la facture prendra. */
export function deliveredSeenAfter(seen: DeliveredCorrectionSeenView): string {
  return `Bon corrigé — ${euros(seen.billableAfterCents)}`;
}

export const SUPPLEMENT_TITLE = 'Article en plus';

/** « Complément — 12,50 € HT » : ce que le complément facturera, hors taxe. */
export function supplementSeenBefore(seen: DeliveredSupplementSeenView): string {
  return `Complément — ${euros(seen.totalHtCents)} HT`;
}

/** « Complément — 13,19 € TTC » : le même complément, toutes taxes. */
export function supplementSeenAfter(seen: DeliveredSupplementSeenView): string {
  return `Complément — ${euros(seen.totalCents)} TTC`;
}

/** Le titre d'un remplacement d'article (`plan-pointage-avant-facture.md`, § 35, partie 7). */
export const SUBSTITUTION_TITLE = 'Article remplacé';

/** « Bon remis — 42,50 € » : ce que le client payait avant le remplacement. */
export function substitutionSeenBefore(seen: SubstitutionSeenView): string {
  return `Bon remis — ${euros(seen.correction.billableBeforeCents)}`;
}

/** « Bon corrigé et complément — 41,90 € » : ce qu'il paiera, jamais plus qu'avant. */
export function substitutionSeenAfter(seen: SubstitutionSeenView): string {
  const after = seen.correction.billableAfterCents + seen.supplement.totalCents;
  return `Bon corrigé et complément — ${euros(after)}`;
}

/** L'argent, ligne par ligne, tel que l'aperçu le dit avant de proposer. */
export function previewMoneySentences(preview: ClosablePreview): readonly string[] {
  const lines: string[] = [];
  if (preview.closesCollection) {
    lines.push(
      'La ligne d’encaissement est fermée : la commande ne sera ni facturée, ni prélevée.',
    );
  }
  if (preview.seen.regime === 'due') {
    lines.push('Le paiement par carte en attente est clos : le client ne pourra plus la régler.');
  }
  if (preview.refundCents > 0) {
    lines.push(`${euros(preview.refundCents)} seront remboursés à la carte.`);
  }
  if (preview.carriesVoucher) {
    lines.push('Le bon de fidélité suit les règles d’une annulation.');
  }
  if (lines.length === 0) {
    lines.push('Aucun argent ne bouge.');
  }
  return lines;
}

/** Un sort tel qu'une pastille le montre. */
export interface ProposalBadge {
  readonly label: string;
  readonly variant: FoldBadgeVariant;
}

export const PROPOSAL_STATUS_BADGES: Readonly<Record<AdjustmentProposalStatus, ProposalBadge>> = {
  pending: { label: 'En attente', variant: 'warning' },
  executing: { label: 'Validation en cours', variant: 'info' },
  approved: { label: 'Validée', variant: 'success' },
  rejected: { label: 'Refusée', variant: 'alert' },
  withdrawn: { label: 'Retirée', variant: 'neutral' },
  failed: { label: 'Échouée', variant: 'alert' },
};

/** « Proposée par Camille Martin, le 29 novembre 2026 à 9 h 12 ». */
export function proposedSentence(proposal: AdjustmentProposalView): string {
  const who = proposal.mine
    ? 'par vous'
    : `par ${proposal.proposedByName ?? 'un membre de l’équipe'}`;
  return `Proposée ${who}, le ${parisMomentLabel(proposal.proposedAt)}`;
}

/** Qui a décidé, et quand : « par Camille Martin, le … », ou rien de plus que l'instant. */
function decidedBy(proposal: AdjustmentProposalView): string {
  const who = proposal.decidedByName ?? 'un membre de l’équipe';
  const when = proposal.decidedAt === null ? '' : `, le ${parisMomentLabel(proposal.decidedAt)}`;
  return `par ${who}${when}`;
}

/** Le sort d'une proposition, en une phrase : ce que « Mes propositions » dit de chacune. */
export function fateSentence(proposal: AdjustmentProposalView): string {
  switch (proposal.status) {
    case 'pending':
      return 'En attente : une autre personne doit la valider.';
    case 'executing':
      return proposal.executingSince === null
        ? 'Une validation est en cours.'
        : `Une validation est en cours depuis le ${parisMomentLabel(proposal.executingSince)}.`;
    case 'approved':
      return `Validée ${decidedBy(proposal)} : la commande est annulée.`;
    case 'rejected':
      return proposal.decisionNote === null
        ? `Refusée ${decidedBy(proposal)}.`
        : `Refusée ${decidedBy(proposal)} — « ${proposal.decisionNote} »`;
    case 'withdrawn':
      return proposal.decidedAt === null
        ? 'Retirée.'
        : `Retirée le ${parisMomentLabel(proposal.decidedAt)}.`;
    case 'failed':
      return proposal.failureMessage === null
        ? `Échouée ${decidedBy(proposal)} : rien n’a été annulé.`
        : `Échouée ${decidedBy(proposal)} : ${proposal.failureMessage}`;
  }
}

/**
 * Une validation commencée sans avoir abouti (§ 30, B1 et S5) : rechargez,
 * et si elle reste en cours, validez de nouveau — la reprise rend le geste
 * déjà fait sans le refaire.
 */
export function executingSentence(proposal: AdjustmentProposalView): string {
  const since =
    proposal.executingSince === null
      ? 'Une validation a commencé'
      : `Une validation a commencé le ${parisMomentLabel(proposal.executingSince)}`;
  return (
    `${since} : rechargez dans un instant. Si elle reste en cours, validez de nouveau pour ` +
    'l’achever : ce qui a déjà été fait ne sera pas refait.'
  );
}
