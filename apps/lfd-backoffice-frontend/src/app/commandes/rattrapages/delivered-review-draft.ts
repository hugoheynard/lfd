import type {
  DeliveredReviewDraftGesturePayload,
  DeliveredReviewDraftPayload,
  DeliveredReviewDraftReasonPayload,
  DeliveredReviewTakenOverPayload,
} from '@lfd/backoffice-contracts';

import type { HandedOverArticle } from './handed-over-note';
import {
  DEFAULT_PRICING,
  globalPricingOf,
  type ExtraInput,
  type GestureInput,
  type OwnReasonInput,
  type ReviewInputState,
  type ReviewRowInput,
} from './delivered-review-input';

/**
 * **Le brouillon de « Revoir le bon remis »** (`plan-revoir-le-bon-remis.md`,
 * § 2.9) : la saisie du panneau traduite vers le brouillon serveur, et
 * retour. Le brouillon ne garde que les écarts au bon remis.
 */

function draftReasonOf(
  reason: OwnReasonInput | null,
): DeliveredReviewDraftReasonPayload | undefined {
  if (reason === null) {
    return undefined;
  }
  return {
    ...(reason.code === null ? {} : { code: reason.code }),
    ...(reason.text === '' ? {} : { text: reason.text }),
  };
}

function ownReasonOfDraft(
  reason: DeliveredReviewDraftReasonPayload | undefined,
): OwnReasonInput | null {
  return reason === undefined ? null : { code: reason.code ?? null, text: reason.text ?? '' };
}

function draftGestureOf(sku: string, gesture: GestureInput): DeliveredReviewDraftGesturePayload {
  return {
    sku,
    ...(gesture.quantity === null || gesture.quantity < 1 ? {} : { quantity: gesture.quantity }),
    mode: gesture.mode,
    ...(gesture.value === null || gesture.mode === 'offered' ? {} : { value: gesture.value }),
    ...(gesture.reasonCode === null ? {} : { reasonCode: gesture.reasonCode }),
    ...(gesture.reasonNote === '' ? {} : { reasonNote: gesture.reasonNote }),
  };
}

function gestureOfDraft(
  draft: DeliveredReviewDraftGesturePayload | undefined,
): GestureInput | null {
  if (draft === undefined) {
    return null;
  }
  const mode = draft.mode ?? 'offered';
  return {
    quantity: draft.quantity ?? null,
    mode,
    value: mode === 'offered' ? null : (draft.value ?? null),
    reasonCode: draft.reasonCode ?? null,
    reasonNote: draft.reasonNote ?? '',
  };
}

/**
 * Ce que le brouillon range : les seuls écarts au bon remis, chaque champ
 * pouvant manquer, et les anciens brouillons dont la saisie est partie.
 */
export function draftPayloadOf(
  state: ReviewInputState,
  articles: readonly HandedOverArticle[],
  takenOver: readonly DeliveredReviewTakenOverPayload[] = [],
): DeliveredReviewDraftPayload {
  const corrections: NonNullable<DeliveredReviewDraftPayload['corrections']>[number][] = [];
  const replacements: NonNullable<DeliveredReviewDraftPayload['replacements']>[number][] = [];
  const gestures: DeliveredReviewDraftGesturePayload[] = [];
  for (const row of state.rows) {
    if (row.gesture !== undefined) {
      gestures.push(draftGestureOf(row.sku, row.gesture));
    }
    const article = articles.find((candidate) => candidate.sku === row.sku);
    const corrected = row.delivered;
    const reason = draftReasonOf(row.reason);
    if (article !== undefined && (corrected !== article.handedOver || reason !== undefined)) {
      corrections.push({
        sku: row.sku,
        ...(corrected === null ? {} : { delivered: corrected }),
        ...(reason === undefined ? {} : { reason }),
      });
    }
    const replacement = row.replacement;
    if (replacement !== null) {
      replacements.push({
        replacedSku: row.sku,
        ...(replacement.replacedQuantity === null
          ? {}
          : { replacedQuantity: replacement.replacedQuantity }),
        ...(replacement.replacementSku.trim() === ''
          ? {}
          : { replacementSku: replacement.replacementSku.trim() }),
        ...(replacement.replacementQuantity === null || replacement.replacementQuantity < 1
          ? {}
          : { replacementQuantity: replacement.replacementQuantity }),
        replacementSaleUnit: replacement.replacementUnit,
        ...(replacement.originalKept ? { originalKept: true } : {}),
        pricing: replacement.pricing,
        ...(reason === undefined ? {} : { reason }),
      });
    }
  }
  const pricing = globalPricingOf(state.rows);
  const extras = state.extras.map((extra) => {
    const own = draftReasonOf(extra.reason);
    return {
      ...(extra.sku.trim() === '' ? {} : { sku: extra.sku.trim() }),
      ...(extra.quantity === null || extra.quantity < 1 ? {} : { quantity: extra.quantity }),
      saleUnit: extra.unit,
      ...(own === undefined ? {} : { reason: own }),
    };
  });
  return {
    ...(corrections.length === 0 ? {} : { corrections }),
    ...(replacements.length === 0 ? {} : { replacements }),
    ...(extras.length === 0 ? {} : { extras }),
    ...(gestures.length === 0 ? {} : { gestures }),
    ...(pricing === null ? {} : { replacementPricing: pricing }),
    ...(state.reasonCode === null ? {} : { reasonCode: state.reasonCode }),
    ...(state.reason === '' ? {} : { reason: state.reason }),
    ...(takenOver.length === 0 ? {} : { takenOver: [...takenOver] }),
  };
}

/** Un brouillon qui ne dit rien. */
export function isEmptyReviewDraft(payload: DeliveredReviewDraftPayload): boolean {
  return Object.keys(payload).length === 0;
}

/** La saisie reconstruite d'un brouillon, et les articles cités qui ne sont plus sur le bon. */
export interface RestoredReview {
  readonly state: ReviewInputState;
  readonly dropped: readonly string[];
  readonly takenOver: readonly DeliveredReviewTakenOverPayload[];
}

/** Rejoue un brouillon sur le bon d'aujourd'hui ; un article disparu est écarté et nommé. */
export function inputOfDraft(
  payload: DeliveredReviewDraftPayload,
  articles: readonly HandedOverArticle[],
  firstKey: number,
): RestoredReview {
  const known = new Set(articles.map((article) => article.sku));
  const dropped = new Set<string>();
  for (const sku of [
    ...(payload.corrections ?? []).map((line) => line.sku),
    ...(payload.replacements ?? []).map((line) => line.replacedSku),
    ...(payload.gestures ?? []).map((line) => line.sku),
  ]) {
    if (sku !== undefined && !known.has(sku)) {
      dropped.add(sku);
    }
  }
  const rows = articles.map((article): ReviewRowInput => {
    const correction = payload.corrections?.find((line) => line.sku === article.sku);
    const replacement = payload.replacements?.find((line) => line.replacedSku === article.sku);
    const gesture = gestureOfDraft(payload.gestures?.find((line) => line.sku === article.sku));
    return {
      ...(gesture === null ? {} : { gesture }),
      sku: article.sku,
      delivered: correction?.delivered ?? article.handedOver,
      // Un seul motif propre par ligne : celui du livré, sinon celui du remplacement.
      reason: ownReasonOfDraft(correction?.reason ?? replacement?.reason),
      replacement:
        replacement === undefined
          ? null
          : {
              replacedQuantity: replacement.replacedQuantity ?? null,
              originalKept: replacement.originalKept ?? false,
              replacementSku: replacement.replacementSku ?? '',
              replacementUnit: replacement.replacementSaleUnit ?? 'piece',
              replacementQuantity: replacement.replacementQuantity ?? null,
              pricing: replacement.pricing ?? payload.replacementPricing ?? DEFAULT_PRICING,
            },
    };
  });
  const extras = (payload.extras ?? []).map((extra, index): ExtraInput => ({
    key: firstKey + index,
    sku: extra.sku ?? '',
    unit: extra.saleUnit ?? 'piece',
    quantity: extra.quantity ?? null,
    reason: ownReasonOfDraft(extra.reason),
  }));
  return {
    state: {
      rows,
      extras,
      reasonCode: payload.reasonCode ?? null,
      reason: payload.reason ?? '',
    },
    dropped: [...dropped],
    takenOver: payload.takenOver ?? [],
  };
}
