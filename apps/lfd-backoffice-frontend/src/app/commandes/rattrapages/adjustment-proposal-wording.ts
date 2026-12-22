/**
 * Les mots de **la validation à deux des rattrapages** (plan
 * `documentation/comptabilite/facturation/le-pointage-et-les-rattrapages.md`) : la cause d'une annulation constatée, jusqu'où la
 * commande est allée, ce que devient sa marchandise, ce que l'argent fait,
 * ce que chaque geste dit de lui-même, et le sort d'une proposition.
 *
 * Rien n'est calculé ici : le régime, les montants, l'étape de l'atelier et
 * le sort arrivent du serveur. Ce fichier ne fait que les DIRE, pour que le
 * dialogue « Constater l'annulation », « À valider » et « Mes propositions »
 * ne puissent pas les dire différemment.
 */

import {
  OBSERVED_CANCELLATION_CAUSE_LABELS,
  OBSERVED_CANCELLATION_CAUSES,
  type AdjustmentGestureResultView,
  type AdjustmentProposalGesture,
  type AdjustmentProposalStatus,
  type AdjustmentProposalView,
  type DeliveredCorrectionSeenView,
  type DeliveredReviewSeenView,
  type DeliveredSupplementSeenView,
  type ObservedCancellationCause,
  type ObservedCancellationPreviewView,
  type ObservedCancellationRegime,
  type ObservedCancellationSeenView,
  type ObservedCancellationWorkshopStage,
  type SubstitutionStoredSeenView,
} from '@lfd/contracts';
import type { FoldBadgeVariant, FoldSelectOption } from 'fold-ng';

import { parisMomentLabel } from '../../comptabilite/handover-adjustment-wording';
import { euros } from '../../comptabilite/invoice-dossier-format';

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

/**
 * L'étape de l'atelier qu'une proposition a figée, sans date : l'instant de
 * la mise en colis n'est pas figé avec elle.
 */
export function workshopStageAtProposal(stage: ObservedCancellationWorkshopStage): string {
  switch (stage) {
    case 'not_produced':
      return 'Pas encore produite.';
    case 'produced':
      return 'Produite, pas colisée.';
    case 'packed':
      return 'Colisée.';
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
  shop_till_prepaid: 'Prépayée en boutique',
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
    case 'shop_till_prepaid':
      return 'Annulée — le remboursement se fait à la caisse de la boutique.';
  }
}

/** Le titre d'un livré corrigé (`le-pointage-et-les-rattrapages.md`). */
export const DELIVERED_CORRECTION_TITLE = 'Livré corrigé';

/** « Bon remis — 42,50 € » : le montant facturable que l'auteur a vu. */
export function deliveredSeenBefore(seen: DeliveredCorrectionSeenView): string {
  return `Bon remis — ${euros(seen.billableBeforeCents)}`;
}

/** « Bon corrigé — 25,50 € » : ce que la facture prendra. */
export function deliveredSeenAfter(seen: DeliveredCorrectionSeenView): string {
  return `Bon corrigé — ${euros(seen.billableAfterCents)}`;
}

export const SUPPLEMENT_TITLE = 'Articles en plus';

/** « Complément — 12,50 € HT » : ce que le complément facturera, hors taxe. */
export function supplementSeenBefore(seen: DeliveredSupplementSeenView): string {
  return `Complément — ${euros(seen.totalHtCents)} HT`;
}

/** « Complément — 13,19 € TTC » : le même complément, toutes taxes. */
export function supplementSeenAfter(seen: DeliveredSupplementSeenView): string {
  return `Complément — ${euros(seen.totalCents)} TTC`;
}

/** Le titre d'un remplacement d'article (`le-pointage-et-les-rattrapages.md`, partie 7). */
export const SUBSTITUTION_TITLE = 'Article remplacé';

export const DELIVERED_REVIEW_TITLE = 'Revue du bon remis';

/**
 * « Bon remis — 41,90 € » ; une revue qui n'ajoute que des articles en plus ne
 * change pas le bon. Les commandes ramenées s'y ajoutent, chacune avec ce
 * qu'elle facturait : « Après » les remplace aussi.
 */
export function deliveredReviewSeenBefore(seen: DeliveredReviewSeenView): string {
  const note =
    seen.correction === null ? 'Bon remis inchangé' : deliveredSeenBefore(seen.correction);
  const moved = (seen.movedGestureOrders ?? []).map(
    (order) => `${order.orderNumber} — ${euros(order.totalCents)}`,
  );
  return [note, ...moved].join(', ');
}

/** « Après la revue — 41,90 € » : le bon corrigé et chaque complément. */
export function deliveredReviewSeenAfter(seen: DeliveredReviewSeenView): string {
  const after =
    (seen.correction?.billableAfterCents ?? 0) +
    (seen.supplement?.totalCents ?? 0) +
    (seen.extrasSupplement?.totalCents ?? 0);
  return seen.correction === null
    ? `Compléments — ${euros(after)}`
    : `Après la revue — ${euros(after)}`;
}

/** « Bon remis — 42,50 € » : ce que le client payait avant le remplacement. */
export function substitutionSeenBefore(seen: SubstitutionStoredSeenView): string {
  return `Bon remis — ${euros(seen.correction.billableBeforeCents)}`;
}

/**
 * « Bon corrigé et complément — 41,90 € » : ce qu'il paiera — plus qu'avant
 * seulement au prix de l'article de remplacement.
 */
export function substitutionSeenAfter(seen: SubstitutionStoredSeenView): string {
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

/** Ce que chaque geste dit de lui-même, de la proposition à son sort. */
export interface ProposalGestureWords {
  /** La phrase de garde du dialogue, juste avant « Proposer ». */
  readonly guard: string;
  /** Le bouton qui confirme « Valider ». */
  readonly confirmLabel: string;
  /** Ce que la validation fera de cette commande, dit avant de valider. */
  readonly confirmMessage: (orderReference: string) => string;
  /** Ce que la validation a fait, après « Validée par … : ». */
  readonly done: string;
  /** Ce qu'une validation échouée n'a pas fait, après « Échouée … : ». */
  readonly undone: string;
  /** Ce que dit la validation qui vient d'aboutir ; le complément créé, s'il est rendu. */
  readonly approved: (orderReference: string, supplementNumber: string | null) => string;
}

export const NOT_YET = 'une autre personne doit valider la proposition.';

/**
 * Les mots de chaque geste — exhaustifs : un geste ajouté au contrat ne
 * compile pas tant qu'il ne dit pas les siens.
 */
export const PROPOSAL_GESTURE_WORDS: Readonly<
  Record<AdjustmentProposalGesture, ProposalGestureWords>
> = {
  observed_cancellation: {
    guard: `Une annulation ne se défait pas. Rien n’est annulé tout de suite : ${NOT_YET}`,
    confirmLabel: 'Valider l’annulation',
    confirmMessage: (ref) => `La commande ${ref} sera annulée. Une annulation ne se défait pas.`,
    done: 'la commande est annulée.',
    undone: 'rien n’a été annulé.',
    approved: (ref) => `Validée : la commande ${ref} est annulée.`,
  },
  delivered_correction: {
    guard:
      'Le bon remis prendra une nouvelle version, et la facture suivra le livré corrigé. ' +
      `Rien n’est corrigé tout de suite : ${NOT_YET}`,
    confirmLabel: 'Valider la correction',
    confirmMessage: (ref) =>
      `Le bon remis de la commande ${ref} prendra une nouvelle version, et la facture suivra ` +
      'le livré corrigé.',
    done: 'le bon remis est corrigé, et la facture suit.',
    undone: 'rien n’a été corrigé.',
    approved: (ref) => `Validée : le bon remis de la commande ${ref} est corrigé.`,
  },
  supplement: {
    guard:
      'Une commande de complément naîtra remise le jour de la commande d’origine, et partira ' +
      `sur la même facture. Rien n’est écrit tout de suite : ${NOT_YET}`,
    confirmLabel: 'Valider le complément',
    confirmMessage: (ref) =>
      `Un complément de la commande ${ref} naîtra remis, et partira sur la même facture.`,
    done: 'le complément est remis, sur la même facture.',
    undone: 'aucun complément n’a été écrit.',
    approved: (ref, number) =>
      number === null
        ? `Validée : le complément de la commande ${ref} est remis.`
        : `Validée : le complément ${number} de la commande ${ref} est remis.`,
  },
  substitution: {
    guard:
      'Le bon remis perdra l’article remplacé (une nouvelle version), et le remplaçant entrera ' +
      'par un complément sur la même facture, au prix choisi. Rien n’est écrit tout de ' +
      `suite : ${NOT_YET}`,
    confirmLabel: 'Valider le remplacement',
    confirmMessage: (ref) =>
      `Le bon remis de la commande ${ref} perdra l’article remplacé, et le remplaçant entrera ` +
      'par un complément sur la même facture.',
    done: 'l’article est remplacé : le bon remis est corrigé, le complément remis.',
    undone: 'rien n’a été remplacé.',
    approved: (ref, number) =>
      number === null
        ? `Validée : l’article de la commande ${ref} est remplacé.`
        : `Validée : l’article de la commande ${ref} est remplacé, par le complément ${number}.`,
  },
  delivered_review: {
    guard:
      'Le bon remis prendra une nouvelle version, et ce qui est parti en plus ou à la place ' +
      `entrera par un complément sur la même facture. Rien n’est écrit tout de suite : ${NOT_YET}`,
    confirmLabel: 'Valider la revue',
    confirmMessage: (ref) =>
      `Le bon remis de la commande ${ref} sera revu, et les compléments partiront sur la même facture.`,
    done: 'le bon remis est revu, et la facture suit.',
    undone: 'rien n’a été revu.',
    approved: (ref, number) =>
      number === null
        ? `Validée : le bon remis de la commande ${ref} est revu.`
        : `Validée : le bon remis de la commande ${ref} est revu, avec le complément ${number}.`,
  },
};

/** La commande de complément qu'une validation a créée, si le geste l'a rendue. */
export interface SupplementOrderLink {
  readonly orderId: string;
  readonly orderNumber: string;
}

/** Lit le complément dans ce que le geste a rendu (`supplementOrderId`, `supplementOrderNumber`). */
export function supplementOrderOf(
  result: AdjustmentGestureResultView | null,
): SupplementOrderLink | null {
  const orderId = result?.['supplementOrderId'];
  const orderNumber = result?.['supplementOrderNumber'];
  return typeof orderId === 'string' && typeof orderNumber === 'string'
    ? { orderId, orderNumber }
    : null;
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

/**
 * Ce que la validation a fait : sur une offerte ou une interne, la facture
 * ne suit pas — le geste est sans argent.
 */
function doneOf(proposal: AdjustmentProposalView, words: ProposalGestureWords): string {
  return proposal.withoutMoney === undefined || proposal.act.gesture === 'observed_cancellation'
    ? words.done
    : 'le geste est fait, sans argent : rien n’est facturé ni encaissé.';
}

/** Le sort d'une proposition, en une phrase : ce que « Mes propositions » dit de chacune. */
export function fateSentence(proposal: AdjustmentProposalView): string {
  const words = PROPOSAL_GESTURE_WORDS[proposal.act.gesture];
  switch (proposal.status) {
    case 'pending':
      return 'En attente : une autre personne doit la valider.';
    case 'executing':
      return proposal.executingSince === null
        ? 'Une validation est en cours.'
        : `Une validation est en cours depuis le ${parisMomentLabel(proposal.executingSince)}.`;
    case 'approved':
      return `Validée ${decidedBy(proposal)} : ${doneOf(proposal, words)}`;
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
        ? `Échouée ${decidedBy(proposal)} : ${words.undone}`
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
