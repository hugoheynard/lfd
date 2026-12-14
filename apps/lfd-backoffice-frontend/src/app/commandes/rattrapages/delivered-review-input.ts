import type {
  DeliveredReviewLineReasonPayload,
  DeliveredReviewReasonCode,
  OrderSaleUnit,
  PreviewDeliveredReviewPayload,
  SubstitutionPricing,
} from '@lfd/contracts';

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

/**
 * Le remplacement déplié sous une ligne. L'article d'origine est repris
 * (`originalKept` faux : la ligne le perd) ou laissé au client (vrai : la
 * ligne garde son livré, et le remplaçant est au prix du remplaçant).
 */
export interface ReplacementInput {
  /** Les articles remplacés, dans l'unité de la ligne ; repris, la ligne les perd. */
  readonly replacedQuantity: number | null;
  readonly originalKept: boolean;
  readonly replacementSku: string;
  readonly replacementUnit: OrderSaleUnit;
  readonly replacementQuantity: number | null;
  readonly reason: OwnReasonInput | null;
}

/**
 * Une ligne du bon. `delivered` est le livré **affiché**, remplacé repris
 * déduit : le livré corrigé vaut `delivered + replacedQuantity` quand
 * l'article d'origine est repris, `delivered` quand il est laissé au client.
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

/** Le seul prix d'un remplaçant dont l'article d'origine est laissé au client. */
export const KEPT_PRICING: SubstitutionPricing = 'replacement';

/** Chaque article du bon, tel qu'il est parti. */
export function initialRows(articles: readonly HandedOverArticle[]): readonly ReviewRowInput[] {
  return articles.map((article) => ({
    sku: article.sku,
    delivered: article.handedOver,
    reason: null,
    replacement: null,
  }));
}

/** Ce qu'un remplacement retire de la ligne : rien quand l'article d'origine est laissé. */
function takenFrom(replacement: ReplacementInput | null): number {
  return replacement === null || replacement.originalKept ? 0 : (replacement.replacedQuantity ?? 0);
}

/** Le livré corrigé de la ligne : l'affiché, plus ce que le remplacement repris lui a pris. */
export function correctedOf(row: ReviewRowInput): number | null {
  return row.delivered === null ? null : row.delivered + takenFrom(row.replacement);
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
      originalKept: false,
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
  const replacement = { ...row.replacement, replacedQuantity: quantity === null ? null : taken };
  return { ...row, delivered: corrected - takenFrom(replacement), replacement };
}

/**
 * « L'article d'origine : repris / laissé au client », à livré corrigé
 * constant : laissé, la ligne retrouve ce que le remplacement lui avait pris ;
 * repris, elle le perd de nouveau.
 */
export function setOriginalKept(row: ReviewRowInput, originalKept: boolean): ReviewRowInput {
  if (row.replacement === null) {
    return row;
  }
  const corrected = correctedOf(row);
  const replacement = { ...row.replacement, originalKept };
  return {
    ...row,
    delivered: corrected === null ? null : Math.max(corrected - takenFrom(replacement), 0),
    replacement,
  };
}

/** La revue porte un remplacement dont l'article d'origine est repris : son prix se choisit. */
export function hasTakenBack(rows: readonly ReviewRowInput[]): boolean {
  return rows.some((row) => row.replacement !== null && !row.replacement.originalKept);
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
          originalKept: replacement.originalKept,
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
  return withPricing(state, { corrections, replacements, extras });
}

/**
 * Le prix des remplaçants : celui choisi dès qu'un article d'origine est
 * repris ; « au prix du remplaçant », forcé, quand tous sont laissés au
 * client — rien n'est perdu à compenser. `null` tant qu'un prix manque.
 */
function withPricing(
  state: ReviewInputState,
  lines: Omit<PreviewDeliveredReviewPayload, 'replacementPricing'>,
): PreviewDeliveredReviewPayload | null {
  if (lines.replacements.length === 0) {
    return { ...lines, replacementPricing: null };
  }
  const takenBack = lines.replacements.some((line) => !line.originalKept);
  const pricing = takenBack ? state.pricing : KEPT_PRICING;
  return pricing === null ? null : { ...lines, replacementPricing: pricing };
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
