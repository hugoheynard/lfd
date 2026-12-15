import type {
  DeliveredReviewDraftPayload,
  DeliveredReviewDraftReasonPayload,
  DeliveredReviewTakenOverPayload,
} from '@lfd/backoffice-contracts';

import type { HandedOverArticle } from './handed-over-note';
import {
  draftGestureOf,
  gesturesTouched,
  NO_GESTURE_CONTEXT,
  restoredGesturesOf,
  servedGesturesOf,
  type ReviewGestureContext,
} from './delivered-review-gestures';
import {
  DEFAULT_PRICING,
  globalPricingOf,
  type ExtraInput,
  type OwnReasonInput,
  type ReviewInputState,
  type ReviewRowInput,
} from './delivered-review-input';

/**
 * **Le brouillon de « Revoir le bon remis »** (`plan-revoir-le-bon-remis.md`,
 * § 2.9) : la saisie du panneau traduite vers le brouillon serveur, et
 * retour. Le brouillon ne garde que les écarts au bon remis. Les gestes
 * commerciaux y sont absents (pas touchés) ou en entier, `[]` compris : tous
 * retirés.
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
  context: ReviewGestureContext = NO_GESTURE_CONTEXT,
): DeliveredReviewDraftPayload {
  const corrections: NonNullable<DeliveredReviewDraftPayload['corrections']>[number][] = [];
  const replacements: NonNullable<DeliveredReviewDraftPayload['replacements']>[number][] = [];
  for (const row of state.rows) {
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
  const moved = state.movedGestureOrders;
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
    ...(gesturesTouched(state.rows, context, moved)
      ? {
          noteGestures: state.rows.flatMap((row) =>
            row.gestures.map((gesture) => draftGestureOf(row.sku, gesture)),
          ),
        }
      : {}),
    ...(moved.length === 0 ? {} : { movedGestureOrders: [...moved] }),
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
  /** Ce que le brouillon disait des gestes et qui ne se rejoue plus, en phrases. */
  readonly gestureWarnings: readonly string[];
  readonly takenOver: readonly DeliveredReviewTakenOverPayload[];
}

/** Une commande de geste du brouillon qui n'est plus à ramener : déjà reprise, ou annulée. */
export const MOVED_ORDER_GONE =
  'Une commande de geste commercial de ce brouillon n’est plus à ramener : vérifiez les gestes des lignes.';

/** Un brouillon dont les gestes ont été saisis sous leur ancienne forme, qui ne s'envoie plus. */
export const OLD_DRAFT_GESTURES =
  'Les gestes commerciaux de ce brouillon ont été saisis avant un changement : refaites-les sur leur ligne.';

/** Rejoue un brouillon sur le bon d'aujourd'hui ; un article disparu est écarté et nommé. */
export function inputOfDraft(
  payload: DeliveredReviewDraftPayload,
  articles: readonly HandedOverArticle[],
  firstKey: number,
  context: ReviewGestureContext = NO_GESTURE_CONTEXT,
): RestoredReview {
  const known = new Set(articles.map((article) => article.sku));
  const dropped = new Set<string>();
  for (const sku of [
    ...(payload.corrections ?? []).map((line) => line.sku),
    ...(payload.replacements ?? []).map((line) => line.replacedSku),
    ...(payload.noteGestures ?? []).map((line) => line.sku),
  ]) {
    if (sku !== undefined && !known.has(sku)) {
      dropped.add(sku);
    }
  }
  const asked = payload.movedGestureOrders ?? [];
  const moved = asked.filter((orderId) =>
    context.movableGestureOrders.some((order) => order.orderId === orderId),
  );
  const rows = articles.map((article): ReviewRowInput => {
    const correction = payload.corrections?.find((line) => line.sku === article.sku);
    const replacement = payload.replacements?.find((line) => line.replacedSku === article.sku);
    return {
      gestures:
        payload.noteGestures === undefined
          ? servedGesturesOf(article.sku, context, moved)
          : restoredGesturesOf(article.sku, payload.noteGestures, context, moved),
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
      movedGestureOrders: moved,
      reasonCode: payload.reasonCode ?? null,
      reason: payload.reason ?? '',
    },
    dropped: [...dropped],
    gestureWarnings: [
      ...(moved.length === asked.length ? [] : [MOVED_ORDER_GONE]),
      ...(payload.gestures === undefined ? [] : [OLD_DRAFT_GESTURES]),
    ],
    takenOver: payload.takenOver ?? [],
  };
}
