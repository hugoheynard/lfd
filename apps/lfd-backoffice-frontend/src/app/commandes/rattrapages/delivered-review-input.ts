import type {
  DeliveredReviewLineReasonPayload,
  DeliveredReviewReasonCode,
  OrderSaleUnit,
  PreviewDeliveredReviewPayload,
  SubstitutionPricing,
} from '@lfd/contracts';
import type {
  DeliveredReviewDraftPayload,
  DeliveredReviewDraftReasonPayload,
  DeliveredReviewTakenOverPayload,
} from '@lfd/backoffice-contracts';

import type { HandedOverArticle } from './handed-over-note';

/**
 * **La saisie de « Revoir le bon remis »** (`plan-revoir-le-bon-remis.md`,
 * partie 1, « Le panneau ») : une ligne par article du bon, son livré, un
 * remplacement éventuel déplié dessous, les articles en plus, le prix des
 * remplaçants et le motif commun. Rien n'est calculé ici en argent : ce
 * fichier traduit la saisie vers l'aperçu et le brouillon, et retour.
 */

/** Un motif propre ; `null` dans la saisie : la part porte le motif commun. */
export interface OwnReasonInput {
  readonly code: DeliveredReviewReasonCode | null;
  readonly text: string;
}

/** Le remplacement déplié sous une ligne. */
export interface ReplacementInput {
  /** Ce que la ligne perd, dans l'unité de la ligne. */
  readonly replacedQuantity: number | null;
  readonly replacementSku: string;
  readonly replacementUnit: OrderSaleUnit;
  readonly replacementQuantity: number | null;
  readonly reason: OwnReasonInput | null;
}

/**
 * Une ligne du bon. `delivered` est le livré **affiché**, remplacé déduit :
 * le livré corrigé vaut `delivered + replacedQuantity`.
 */
export interface ReviewRowInput {
  readonly sku: string;
  readonly delivered: number | null;
  readonly reason: OwnReasonInput | null;
  readonly replacement: ReplacementInput | null;
}

/** Un article parti en plus, sans ligne d'origine. */
export interface ExtraInput {
  readonly key: number;
  readonly sku: string;
  readonly unit: OrderSaleUnit;
  readonly quantity: number | null;
  readonly reason: OwnReasonInput | null;
}

export interface ReviewInputState {
  readonly rows: readonly ReviewRowInput[];
  readonly extras: readonly ExtraInput[];
  readonly pricing: SubstitutionPricing | null;
  readonly reasonCode: DeliveredReviewReasonCode | null;
  readonly reason: string;
}

const OTHER: DeliveredReviewReasonCode = 'other';

/** Chaque article du bon, tel qu'il est parti. */
export function initialRows(articles: readonly HandedOverArticle[]): readonly ReviewRowInput[] {
  return articles.map((article) => ({
    sku: article.sku,
    delivered: article.handedOver,
    reason: null,
    replacement: null,
  }));
}

/** Le livré corrigé de la ligne : l'affiché, plus ce que le remplacement lui a pris. */
export function correctedOf(row: ReviewRowInput): number | null {
  return row.delivered === null ? null : row.delivered + (row.replacement?.replacedQuantity ?? 0);
}

/** La ligne dit un autre livré que le bon. */
export function isCorrected(row: ReviewRowInput, article: HandedOverArticle): boolean {
  return correctedOf(row) !== article.handedOver;
}

/** La ligne est altérée : un livré corrigé, ou un remplacement. */
export function isAltered(row: ReviewRowInput, article: HandedOverArticle): boolean {
  return isCorrected(row, article) || row.replacement !== null;
}

/** « Remplacer » : la ligne perd tout son livré au profit d'un remplaçant à choisir. */
export function openReplacement(row: ReviewRowInput): ReviewRowInput {
  const all = row.delivered ?? 0;
  return {
    ...row,
    delivered: 0,
    replacement: {
      replacedQuantity: all > 0 ? all : null,
      replacementSku: '',
      replacementUnit: 'piece',
      replacementQuantity: all > 0 ? all : null,
      reason: null,
    },
  };
}

/** « Annuler » : la sous-ligne se replie, et la ligne retrouve ce qu'elle avait perdu. */
export function closeReplacement(row: ReviewRowInput): ReviewRowInput {
  return { ...row, delivered: correctedOf(row), replacement: null };
}

/** Change la quantité remplacée, à livré corrigé constant. */
export function setReplacedQuantity(row: ReviewRowInput, quantity: number | null): ReviewRowInput {
  if (row.replacement === null) {
    return row;
  }
  const corrected = correctedOf(row) ?? 0;
  const taken = Math.min(Math.max(quantity ?? 0, 0), corrected);
  return {
    ...row,
    delivered: corrected - taken,
    replacement: { ...row.replacement, replacedQuantity: quantity === null ? null : taken },
  };
}

/** Un motif propre complet : son code, et le texte quand « Autre » le demande. */
function ownReasonComplete(reason: OwnReasonInput | null): boolean {
  return (
    reason === null ||
    (reason.code !== null && (reason.code !== OTHER || reason.text.trim() !== ''))
  );
}

function reasonPayloadOf(reason: OwnReasonInput | null): DeliveredReviewLineReasonPayload | null {
  return reason?.code == null ? null : { code: reason.code, text: reason.text.trim() };
}

/** Le motif commun et tous les motifs propres sont complets. */
export function reasonsComplete(state: ReviewInputState): boolean {
  const common =
    state.reasonCode !== null && (state.reasonCode !== OTHER || state.reason.trim() !== '');
  return (
    common &&
    state.rows.every(
      (row) => ownReasonComplete(row.reason) && ownReasonComplete(row.replacement?.reason ?? null),
    ) &&
    state.extras.every((extra) => ownReasonComplete(extra.reason))
  );
}

/**
 * **Les écarts envoyés** à l'aperçu et à la proposition ; `null` tant que la
 * saisie est incomplète ou ne dit rien. `locked` : le bon porte un
 * remplacement au prix d'origine, seuls les articles en plus partent.
 */
export function reviewInputOf(
  state: ReviewInputState,
  articles: readonly HandedOverArticle[],
  locked: boolean,
): PreviewDeliveredReviewPayload | null {
  const corrections: PreviewDeliveredReviewPayload['corrections'][number][] = [];
  const replacements: PreviewDeliveredReviewPayload['replacements'][number][] = [];
  if (!locked) {
    for (const row of state.rows) {
      const article = articles.find((candidate) => candidate.sku === row.sku);
      const corrected = correctedOf(row);
      if (article === undefined || corrected === null || corrected > article.ordered) {
        return null;
      }
      if (corrected !== article.handedOver) {
        corrections.push({
          sku: row.sku,
          delivered: corrected,
          reason: reasonPayloadOf(row.reason),
        });
      }
      const replacement = row.replacement;
      if (replacement !== null) {
        if (
          replacement.replacedQuantity === null ||
          replacement.replacedQuantity < 1 ||
          replacement.replacementSku.trim() === '' ||
          replacement.replacementQuantity === null ||
          replacement.replacementQuantity < 1
        ) {
          return null;
        }
        replacements.push({
          replacedSku: row.sku,
          replacedQuantity: replacement.replacedQuantity,
          replacementSku: replacement.replacementSku.trim(),
          replacementQuantity: replacement.replacementQuantity,
          replacementSaleUnit: replacement.replacementUnit,
          reason: reasonPayloadOf(replacement.reason),
        });
      }
    }
  }
  const extras: PreviewDeliveredReviewPayload['extras'][number][] = [];
  for (const extra of state.extras) {
    if (extra.sku.trim() === '' || extra.quantity === null || extra.quantity < 1) {
      return null;
    }
    extras.push({
      sku: extra.sku.trim(),
      quantity: extra.quantity,
      saleUnit: extra.unit,
      reason: reasonPayloadOf(extra.reason),
    });
  }
  if (corrections.length + replacements.length + extras.length === 0) {
    return null;
  }
  if (replacements.length > 0 && state.pricing === null) {
    return null;
  }
  return {
    corrections,
    replacements,
    extras,
    replacementPricing: replacements.length > 0 ? state.pricing : null,
  };
}

/** Le même envoi, sans les motifs : l'aperçu ne dépend pas d'eux, il ne se relit pas pour eux. */
export function previewKeyOf(input: PreviewDeliveredReviewPayload | null): string | null {
  if (input === null) {
    return null;
  }
  return JSON.stringify({
    corrections: input.corrections.map(({ sku, delivered }) => ({ sku, delivered })),
    replacements: input.replacements.map(({ reason: _reason, ...rest }) => rest),
    extras: input.extras.map(({ reason: _reason, ...rest }) => rest),
    replacementPricing: input.replacementPricing,
  });
}

/** « 1 livré corrigé · 1 remplacement · 1 en plus » ; vide sans écart. */
export function reviewSummary(input: PreviewDeliveredReviewPayload | null): string {
  if (input === null) {
    return '';
  }
  const parts = [
    count(input.corrections.length, 'livré corrigé', 'livrés corrigés'),
    count(input.replacements.length, 'remplacement', 'remplacements'),
    count(input.extras.length, 'en plus', 'en plus'),
  ].filter((part) => part !== null);
  return parts.join(' · ');
}

function count(n: number, one: string, many: string): string | null {
  return n === 0 ? null : `${String(n)} ${n === 1 ? one : many}`;
}

// ── Le brouillon ────────────────────────────────────────────────────────────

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
    return {
      sku: article.sku,
      delivered: Math.max(corrected - (replaced ?? 0), 0),
      reason: ownReasonOfDraft(correction?.reason),
      replacement:
        replacement === undefined
          ? null
          : {
              replacedQuantity: replaced,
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
