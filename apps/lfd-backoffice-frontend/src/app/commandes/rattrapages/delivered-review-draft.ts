import type {
  DeliveredReviewDraftPayload,
  DeliveredReviewDraftReasonPayload,
  DeliveredReviewTakenOverPayload,
} from '@lfd/backoffice-contracts';

import type { HandedOverArticle } from './handed-over-note';
import {
  correctedOf,
  type ExtraInput,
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
  for (const row of state.rows) {
    const article = articles.find((candidate) => candidate.sku === row.sku);
    const corrected = correctedOf(row);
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
      const own = draftReasonOf(replacement.reason);
      replacements.push({
        replacedSku: row.sku,
        ...(replacement.replacedQuantity === null || replacement.replacedQuantity < 1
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
        ...(own === undefined ? {} : { reason: own }),
      });
    }
  }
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
    ...(state.pricing === null ? {} : { replacementPricing: state.pricing }),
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
  ]) {
    if (sku !== undefined && !known.has(sku)) {
      dropped.add(sku);
    }
  }
  const rows = articles.map((article): ReviewRowInput => {
    const correction = payload.corrections?.find((line) => line.sku === article.sku);
    const replacement = payload.replacements?.find((line) => line.replacedSku === article.sku);
    const corrected = correction?.delivered ?? article.handedOver;
    const replaced = replacement?.replacedQuantity ?? null;
    // Laissé au client, la ligne garde son livré ; un brouillon d'avant ce choix est repris.
    const originalKept = replacement?.originalKept ?? false;
    return {
      sku: article.sku,
      delivered: Math.max(corrected - (originalKept ? 0 : (replaced ?? 0)), 0),
      reason: ownReasonOfDraft(correction?.reason),
      replacement:
        replacement === undefined
          ? null
          : {
              replacedQuantity: replaced,
              originalKept,
              replacementSku: replacement.replacementSku ?? '',
              replacementUnit: replacement.replacementSaleUnit ?? 'piece',
              replacementQuantity: replacement.replacementQuantity ?? null,
              reason: ownReasonOfDraft(replacement.reason),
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
      pricing: payload.replacementPricing ?? null,
      reasonCode: payload.reasonCode ?? null,
      reason: payload.reason ?? '',
    },
    dropped: [...dropped],
    takenOver: payload.takenOver ?? [],
  };
}
