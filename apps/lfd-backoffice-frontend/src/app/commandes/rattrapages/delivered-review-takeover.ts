import {
  instantToLocal,
  type AdjustmentDraftView,
  type DeliveredReviewReasonCode,
} from '@lfd/contracts';
import type {
  DeliveredCorrectionDraftPayload,
  DeliveredReviewTakenOverPayload,
  SubstitutionDraftPayload,
  SupplementDraftPayload,
} from '@lfd/backoffice-contracts';

import { civilDayLabel } from '../../comptabilite/handover-adjustment-wording';
import { NO_GESTURE_CONTEXT, type ReviewGestureContext } from './delivered-review-gestures';
import {
  DEFAULT_PRICING,
  initialRows,
  type ExtraInput,
  type OwnReasonInput,
  type ReviewInputState,
  type ReviewRowInput,
} from './delivered-review-input';
import type { HandedOverArticle } from './handed-over-note';

/**
 * **La reprise des anciens brouillons** (décidé par Hugo le 2026-12-14) :
 * « Revoir le bon remis » ouvert sans brouillon à lui, sur une commande qui
 * en a un vivant d'un des trois anciens gestes du livré, part de leur saisie.
 * Plusieurs sont fusionnés ; l'aperçu tranche les conflits. Les brouillons
 * repris se closent avec la proposition de la revue, à la révision lue.
 */

/** Les brouillons vivants des trois anciens gestes ; `null` : aucun. */
export interface OldDrafts {
  readonly correction: AdjustmentDraftView<DeliveredCorrectionDraftPayload> | null;
  readonly substitution: AdjustmentDraftView<SubstitutionDraftPayload> | null;
  readonly supplement: AdjustmentDraftView<SupplementDraftPayload> | null;
}

/** Le nom d'un ancien geste, tel que la phrase de reprise le dit. */
const TAKEN_OVER_LABELS: Readonly<Record<DeliveredReviewTakenOverPayload['gesture'], string>> = {
  delivered_correction: 'Livré corrigé',
  substitution: 'Article remplacé',
  supplement: 'Articles en plus',
};

/** « Repris du brouillon « Livré corrigé » du 12 décembre 2026 ». */
export function takenOverSentence(draft: DeliveredReviewTakenOverPayload): string {
  const day = civilDayLabel(instantToLocal(new Date(draft.updatedAt)).day);
  return `Repris du brouillon « ${TAKEN_OVER_LABELS[draft.gesture]} » du ${day}.`;
}

/** Ce qu'un ancien brouillon dit de son motif. */
interface DraftReason {
  readonly reasonCode?: DeliveredReviewReasonCode | undefined;
  readonly reason?: string | undefined;
}

interface Reason {
  readonly code: DeliveredReviewReasonCode;
  readonly text: string;
}

/** La saisie fusionnée, les brouillons repris, et ce qui ne se pose plus sur le bon. */
export interface TakenOver {
  readonly state: ReviewInputState;
  readonly takenOver: readonly DeliveredReviewTakenOverPayload[];
  readonly dropped: readonly string[];
}

/**
 * Fusionne les anciens brouillons sur le bon d'aujourd'hui ; `null` : aucun.
 * Le motif du premier devient le motif commun ; une part reprise d'un
 * brouillon au motif différent porte le sien en motif propre.
 */
export function takeOverOldDrafts(
  drafts: OldDrafts,
  articles: readonly HandedOverArticle[],
  firstKey: number,
  context: ReviewGestureContext = NO_GESTURE_CONTEXT,
): TakenOver | null {
  const taken = [
    drafts.correction === null ? null : refOf(drafts.correction, 'delivered_correction'),
    drafts.substitution === null ? null : refOf(drafts.substitution, 'substitution'),
    drafts.supplement === null ? null : refOf(drafts.supplement, 'supplement'),
  ].filter((ref) => ref !== null);
  if (taken.length === 0) {
    return null;
  }
  const reasons = [drafts.correction, drafts.substitution, drafts.supplement]
    .map((draft) => reasonOf(draft?.payload))
    .filter((reason) => reason !== null);
  const common = reasons[0] ?? null;
  const ownOf = (payload: DraftReason | undefined): OwnReasonInput | null => {
    const reason = reasonOf(payload);
    return reason === null || common === null || sameReason(reason, common) ? null : reason;
  };
  const dropped: string[] = [];
  let rows = applyCorrection(
    initialRows(articles, context),
    drafts.correction?.payload,
    ownOf(drafts.correction?.payload),
    dropped,
  );
  rows = applySubstitution(
    rows,
    drafts.substitution?.payload,
    ownOf(drafts.substitution?.payload),
    dropped,
  );
  const supplementOwn = ownOf(drafts.supplement?.payload);
  const extras = (drafts.supplement?.payload.lines ?? []).map((line, index): ExtraInput => ({
    key: firstKey + index,
    sku: line.sku ?? '',
    unit: line.saleUnit ?? 'piece',
    quantity: line.quantity ?? null,
    reason: supplementOwn,
  }));
  return {
    state: {
      rows,
      extras,
      movedGestureOrders: [],
      reasonCode: common?.code ?? null,
      reason: common?.text ?? '',
    },
    takenOver: taken,
    dropped,
  };
}

function refOf(
  draft: AdjustmentDraftView<unknown>,
  gesture: DeliveredReviewTakenOverPayload['gesture'],
): DeliveredReviewTakenOverPayload {
  return { id: draft.id, revision: draft.revision, gesture, updatedAt: draft.updatedAt };
}

function reasonOf(payload: DraftReason | undefined): Reason | null {
  return payload?.reasonCode === undefined
    ? null
    : { code: payload.reasonCode, text: payload.reason ?? '' };
}

function sameReason(a: Reason, b: Reason): boolean {
  return a.code === b.code && a.text.trim() === b.text.trim();
}

function applyCorrection(
  rows: readonly ReviewRowInput[],
  payload: DeliveredCorrectionDraftPayload | undefined,
  own: OwnReasonInput | null,
  dropped: string[],
): readonly ReviewRowInput[] {
  const changes = payload?.changes ?? [];
  for (const change of changes) {
    if (!rows.some((row) => row.sku === change.sku)) {
      dropped.push(change.sku);
    }
  }
  return rows.map((row) => {
    const change = changes.find((candidate) => candidate.sku === row.sku);
    return change === undefined ? row : { ...row, delivered: change.quantity, reason: own };
  });
}

function applySubstitution(
  rows: readonly ReviewRowInput[],
  payload: SubstitutionDraftPayload | undefined,
  own: OwnReasonInput | null,
  dropped: string[],
): readonly ReviewRowInput[] {
  const pricing = payload?.pricing ?? null;
  let next = rows;
  for (const line of payload?.lines ?? []) {
    const sku = line.replaced?.sku;
    const at = next.findIndex((row) => row.sku === sku);
    const row = next[at];
    // Un remplacé absent du bon, ou déjà remplacé : la revue n'en porte qu'un par ligne.
    if (row === undefined || row.replacement !== null) {
      if (sku !== undefined) {
        dropped.push(sku);
      }
      continue;
    }
    // L'ancien brouillon nommait ses remplacés : ils se recopient, « Parti » reste
    // celui du bon et aucune correction ne part pour ce SKU (le serveur déduit).
    const updated: ReviewRowInput = {
      ...row,
      // Un seul motif propre par ligne : celui du livré l'emporte.
      reason: row.reason ?? own,
      replacement: {
        replacedQuantity: line.replaced?.quantity ?? null,
        // Un ancien remplacement reprenait toujours l'article d'origine.
        originalKept: false,
        replacementSku: line.replacement?.sku ?? '',
        replacementUnit: line.replacement?.saleUnit ?? 'piece',
        replacementQuantity: line.replacement?.quantity ?? null,
        pricing: pricing ?? DEFAULT_PRICING,
      },
    };
    next = next.map((current, index) => (index === at ? updated : current));
  }
  return next;
}
