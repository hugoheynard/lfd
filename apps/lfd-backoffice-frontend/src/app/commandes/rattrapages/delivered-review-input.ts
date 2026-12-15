import type {
  DeliveredReviewGesturePayload,
  DeliveredReviewLineReasonPayload,
  DeliveredReviewReasonCode,
  GestureReasonCode,
  OneOffGestureMode,
  OrderSaleUnit,
  PreviewDeliveredReviewPayload,
  SubstitutionPricing,
} from '@lfd/contracts';

import type { HandedOverArticle } from './handed-over-note';

/**
 * **La saisie de « Revoir le bon remis »**
 * (`documentation/commandes/back-office/revoir-le-bon-remis/SPEC.md`, §§ 3–4) :
 * une ligne par article du bon — ce qui est vraiment parti, un remplacement
 * éventuel déplié dessous, un motif propre —, les articles en plus et le
 * motif commun. Rien n'est calculé ici en argent : ce fichier borne la saisie
 * et la traduit vers l'aperçu, et retour.
 */

/** Un motif propre ; `null` dans la saisie : la ligne porte le motif commun. */
export interface OwnReasonInput {
  readonly code: DeliveredReviewReasonCode | null;
  readonly text: string;
}

/**
 * Le remplacement déplié sous une ligne. Les originaux sont **absents ou
 * repris** (`originalKept` faux : ceux qui ne sont pas partis ne sont plus
 * facturés — le serveur les compte, l'écran ne saisit que « Parti »), ou
 * **gardés par le client** (vrai : les deux articles sont facturés).
 */
export interface ReplacementInput {
  /**
   * « dont remplacés par … » : `null` tant que la personne n'y a pas touché —
   * le serveur prend alors tous les manquants. Borné par ce qu'il sert.
   */
  readonly replacedQuantity: number | null;
  readonly originalKept: boolean;
  readonly replacementSku: string;
  readonly replacementUnit: OrderSaleUnit;
  /** Les remplaçants : 1 au moins, sans maximum. */
  readonly replacementQuantity: number | null;
  /** Le prix des remplaçants quand les originaux manquent ; sans effet s'ils sont gardés. */
  readonly pricing: SubstitutionPricing;
}

/**
 * Le geste commercial déplié sous une ligne (`plan-geste-commercial.md`,
 * § 4) : N articles partis, offerts, réduits d'un pourcentage ou à un prix
 * par article. `value` est dans l'unité du contrat — points de base d'un
 * pourcentage, millicentimes d'un prix —, `null` tant qu'elle n'est pas
 * tapée et toujours pour « offert ». Aucun prix n'est calculé ici : le
 * serveur borne N et refuse un geste sous la limite, avec le maximum.
 */
export interface GestureInput {
  readonly quantity: number | null;
  readonly mode: OneOffGestureMode;
  readonly value: number | null;
  readonly reasonCode: GestureReasonCode | null;
  readonly reasonNote: string;
}

/**
 * Une ligne du bon. `delivered` est ce qui est vraiment parti de l'article
 * commandé (la colonne « Parti »), de 0 au commandé — le seul chiffre de
 * l'original, remplacement ouvert ou non. Les manquants qu'un remplacement
 * compense, le serveur les déduit (`figures.lines[].missingQuantity`).
 */
export interface ReviewRowInput {
  readonly sku: string;
  readonly delivered: number | null;
  /** Le motif propre de la ligne, vaut pour son livré ET son remplacement. */
  readonly reason: OwnReasonInput | null;
  readonly replacement: ReplacementInput | null;
  /** Le geste commercial de la ligne ; absent : aucun. */
  readonly gesture?: GestureInput;
}

/** Un article parti en plus, sans ligne d'origine. */
export interface ExtraInput {
  readonly key: number;
  readonly sku: string;
  readonly unit: OrderSaleUnit;
  readonly quantity: number | null;
  /** Le motif propre d'un brouillon ancien ; l'écran n'en pose pas sur un article en plus. */
  readonly reason: OwnReasonInput | null;
}

export interface ReviewInputState {
  readonly rows: readonly ReviewRowInput[];
  readonly extras: readonly ExtraInput[];
  readonly reasonCode: DeliveredReviewReasonCode | null;
  readonly reason: string;
}

const OTHER: DeliveredReviewReasonCode = 'other';

/** Le prix d'un remplacement neuf : celui des originaux, le client paie pareil (SPEC § 4). */
export const DEFAULT_PRICING: SubstitutionPricing = 'as_ordered';

/** Le seul prix de remplaçants dont les originaux sont gardés : rien n'est perdu à compenser. */
export const KEPT_PRICING: SubstitutionPricing = 'replacement';

/** Le motif propre proposé quand on en ouvre un (celui de la maquette). */
export const DEFAULT_OWN_REASON: DeliveredReviewReasonCode = 'incomplete_batch';

/** Chaque article du bon, tel qu'il est parti. */
export function initialRows(articles: readonly HandedOverArticle[]): readonly ReviewRowInput[] {
  return articles.map((article) => ({
    sku: article.sku,
    delivered: article.handedOver,
    reason: null,
    replacement: null,
  }));
}

/** Un nombre borné ; `null` (champ vidé) reste `null`. */
function clamp(value: number | null, min: number, max: number): number | null {
  return value === null ? null : Math.min(Math.max(value, min), max);
}

/** Le parti, borné de 0 au commandé. */
export function setDelivered(
  row: ReviewRowInput,
  article: HandedOverArticle,
  delivered: number | null,
): ReviewRowInput {
  return { ...row, delivered: clamp(delivered, 0, article.ordered) };
}

/**
 * L'icône « remplacé » : le bloc se déplie avec le premier article du
 * catalogue, un remplaçant et le prix des originaux. « Parti » reste ce
 * qu'il était : c'est en le baissant qu'on dit les manquants.
 */
export function openReplacement(
  row: ReviewRowInput,
  first: { readonly sku: string; readonly saleUnit: OrderSaleUnit } | null,
): ReviewRowInput {
  return {
    ...row,
    replacement: {
      replacedQuantity: null,
      originalKept: false,
      replacementSku: first?.sku ?? '',
      replacementUnit: first?.saleUnit ?? 'piece',
      replacementQuantity: 1,
      pricing: DEFAULT_PRICING,
    },
  };
}

/** « Geste commercial » : le bloc se déplie sur un article offert, sans motif choisi. */
export function openGesture(row: ReviewRowInput): ReviewRowInput {
  return {
    ...row,
    gesture: { quantity: 1, mode: 'offered', value: null, reasonCode: null, reasonNote: '' },
  };
}

/**
 * « Offrir l'article laissé » : un geste « offert » sur la ligne, pour les
 * articles laissés au client — ceux que la revue envoie comme remplacés
 * (`reviewInputOf`), c'est-à-dire le parti. Le motif reste à choisir.
 */
export function offerKept(row: ReviewRowInput): ReviewRowInput {
  return {
    ...row,
    gesture: {
      quantity: row.delivered,
      mode: 'offered',
      value: null,
      reasonCode: row.gesture?.reasonCode ?? null,
      reasonNote: row.gesture?.reasonNote ?? '',
    },
  };
}

/** « Retirer le geste » : le bloc se referme, le geste disparaît. */
export function closeGesture(row: ReviewRowInput): ReviewRowInput {
  const { gesture: _gesture, ...rest } = row;
  return rest;
}

/** Le nombre d'articles du geste : 1 au moins ; le maximum est celui du serveur. */
export function setGestureQuantity(row: ReviewRowInput, quantity: number | null): ReviewRowInput {
  if (row.gesture === undefined) {
    return row;
  }
  const next = quantity === null ? null : Math.max(quantity, 1);
  return { ...row, gesture: { ...row.gesture, quantity: next } };
}

/** Une autre forme : la valeur tapée pour l'ancienne ne vaut pas pour la nouvelle. */
export function setGestureMode(row: ReviewRowInput, mode: OneOffGestureMode): ReviewRowInput {
  if (row.gesture === undefined || row.gesture.mode === mode) {
    return row;
  }
  return { ...row, gesture: { ...row.gesture, mode, value: null } };
}

/** « Ce n'était pas un remplacement » : le bloc se referme, le remplacement disparaît. */
export function closeReplacement(row: ReviewRowInput): ReviewRowInput {
  return { ...row, replacement: null };
}

/**
 * « dont remplacés » : borné de 1 aux manquants que le serveur a comptés ;
 * sans leur compte (`null`, un aperçu refusé), seulement par 1 — le serveur
 * bornera, et la saisie reste corrigeable.
 */
export function setReplacedQuantity(
  row: ReviewRowInput,
  quantity: number | null,
  missing: number | null,
): ReviewRowInput {
  if (row.replacement === null) {
    return row;
  }
  return {
    ...row,
    replacement: {
      ...row.replacement,
      replacedQuantity: clamp(quantity, 1, missing ?? Number.POSITIVE_INFINITY),
    },
  };
}

/** Les remplaçants, 1 au moins, sans maximum. */
export function setReplacementQuantity(
  row: ReviewRowInput,
  quantity: number | null,
): ReviewRowInput {
  if (row.replacement === null) {
    return row;
  }
  const next = quantity === null ? null : Math.max(quantity, 1);
  return { ...row, replacement: { ...row.replacement, replacementQuantity: next } };
}

/** Le remplacement est repris : les originaux qui ne sont pas partis manquent. */
export function isTakenBack(row: ReviewRowInput): boolean {
  return row.replacement !== null && !row.replacement.originalKept;
}

/** La ligne est modifiée : un autre parti que le bon, ou un remplacement. */
export function isAltered(row: ReviewRowInput, article: HandedOverArticle): boolean {
  return (
    row.delivered !== article.handedOver || row.replacement !== null || row.gesture !== undefined
  );
}

const OTHER_GESTURE: GestureReasonCode = 'other';

/** Le motif du geste est complet : choisi, et précisé quand c'est « Autre ». */
function gestureReasonComplete(gesture: GestureInput): boolean {
  return (
    gesture.reasonCode !== null &&
    (gesture.reasonCode !== OTHER_GESTURE || gesture.reasonNote.trim() !== '')
  );
}

/** Un geste qui ne s'envoie pas encore : sans nombre, sans valeur, ou sans motif. */
function gestureIncomplete(gesture: GestureInput | undefined): boolean {
  if (gesture === undefined) {
    return false;
  }
  return (
    gesture.quantity === null ||
    gesture.quantity < 1 ||
    gesture.reasonCode === null ||
    (gesture.mode !== 'offered' && gesture.value === null)
  );
}

/** Le geste tel que le contrat le lit ; `null` tant qu'il est incomplet. */
function gesturePayloadOf(
  sku: string,
  gesture: GestureInput,
): DeliveredReviewGesturePayload | null {
  if (gestureIncomplete(gesture) || gesture.quantity === null || gesture.reasonCode === null) {
    return null;
  }
  return {
    sku,
    quantity: gesture.quantity,
    mode: gesture.mode,
    value: gesture.mode === 'offered' ? null : gesture.value,
    reasonCode: gesture.reasonCode,
    reasonNote: gesture.reasonNote.trim(),
  };
}

/** Un motif complet : son code, et le texte quand « Autre » le demande. */
function reasonComplete(code: DeliveredReviewReasonCode | null, text: string): boolean {
  return code !== null && (code !== OTHER || text.trim() !== '');
}

function reasonPayloadOf(reason: OwnReasonInput | null): DeliveredReviewLineReasonPayload | null {
  return reason?.code == null ? null : { code: reason.code, text: reason.text.trim() };
}

/** Le motif commun et tous les motifs propres sont complets. */
export function reasonsComplete(state: ReviewInputState): boolean {
  const own = (reason: OwnReasonInput | null): boolean =>
    reason === null || reasonComplete(reason.code, reason.text);
  return (
    reasonComplete(state.reasonCode, state.reason) &&
    state.rows.every(
      (row) => own(row.reason) && (row.gesture === undefined || gestureReasonComplete(row.gesture)),
    ) &&
    state.extras.every((extra) => own(extra.reason))
  );
}

/** Une ligne dont la saisie ne s'envoie pas encore : un parti vidé, un remplacement incomplet. */
function rowIncomplete(row: ReviewRowInput, article: HandedOverArticle | undefined): boolean {
  if (article === undefined || row.delivered === null || row.delivered > article.ordered) {
    return true;
  }
  if (gestureIncomplete(row.gesture)) {
    return true;
  }
  const replacement = row.replacement;
  return (
    replacement !== null &&
    (replacement.replacementSku.trim() === '' ||
      replacement.replacementQuantity === null ||
      replacement.replacementQuantity < 1)
  );
}

function extraIncomplete(extra: ExtraInput): boolean {
  return extra.sku.trim() === '' || extra.quantity === null || extra.quantity < 1;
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
  const gestures: DeliveredReviewGesturePayload[] = [];
  if (!locked) {
    for (const row of state.rows) {
      const article = articles.find((candidate) => candidate.sku === row.sku);
      if (rowIncomplete(row, article) || article === undefined || row.delivered === null) {
        return null;
      }
      const reason = reasonPayloadOf(row.reason);
      if (row.delivered !== article.handedOver) {
        corrections.push({ sku: row.sku, delivered: row.delivered, reason });
      }
      const replacement = row.replacement;
      if (replacement !== null) {
        replacements.push({
          replacedSku: row.sku,
          // Repris : ce que la personne a dit, sinon `null` (le serveur prend tous les
          // manquants). Laissé au client, le contrat veut le remplacé dit : le parti.
          replacedQuantity: replacement.originalKept ? row.delivered : replacement.replacedQuantity,
          replacementSku: replacement.replacementSku.trim(),
          replacementQuantity: replacement.replacementQuantity ?? 1,
          replacementSaleUnit: replacement.replacementUnit,
          originalKept: replacement.originalKept,
          // Gardés, les remplaçants sont au prix du remplaçant : « au prix d'origine » ne vaut que repris.
          pricing: replacement.originalKept ? KEPT_PRICING : replacement.pricing,
          reason,
        });
      }
      const gesture = row.gesture === undefined ? null : gesturePayloadOf(row.sku, row.gesture);
      if (gesture !== null) {
        gestures.push(gesture);
      }
    }
  }
  const extras: PreviewDeliveredReviewPayload['extras'][number][] = [];
  for (const extra of state.extras) {
    if (extraIncomplete(extra)) {
      return null;
    }
    extras.push({
      sku: extra.sku.trim(),
      quantity: extra.quantity ?? 1,
      saleUnit: extra.unit,
      reason: reasonPayloadOf(extra.reason),
    });
  }
  if (corrections.length + replacements.length + extras.length + gestures.length === 0) {
    return null;
  }
  return {
    corrections,
    replacements,
    extras,
    // Sans geste, le champ manque : l'envoi reste celui d'avant le geste commercial.
    ...(gestures.length === 0 ? {} : { gestures }),
    replacementPricing: globalPricingOf(state.rows),
  };
}

/**
 * Le prix par défaut de la revue (`replacementPricing`), pour un serveur qui
 * ne lirait pas encore celui de chaque remplacement : le premier repris ; « au
 * prix du remplaçant » quand tous les originaux sont gardés ; `null` sans
 * remplacement. Chaque remplacement envoie aussi le sien (`pricing`).
 */
export function globalPricingOf(rows: readonly ReviewRowInput[]): SubstitutionPricing | null {
  const replaced = rows.filter((row) => row.replacement !== null);
  if (replaced.length === 0) {
    return null;
  }
  const takenBack = replaced.find(isTakenBack);
  return takenBack?.replacement?.pricing ?? KEPT_PRICING;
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
    // Le motif du geste compte : le serveur refuse « Autre » sans texte, et doit le relire précisé.
    ...(input.gestures === undefined
      ? {}
      : {
          gestures: input.gestures.map(({ reasonNote, ...rest }) => ({
            ...rest,
            noted: reasonNote !== '',
          })),
        }),
    replacementPricing: input.replacementPricing,
  });
}

/** Ce qui retient « Valider », dit au pied ; `null` : rien. */
export type ReviewBlocker =
  /** Rien n'a changé : la synthèse le dit, le pied se tait. */
  | { readonly kind: 'nothing' }
  /** Une ligne ne s'envoie pas encore (un champ vidé, un remplaçant manquant). */
  | { readonly kind: 'incomplete' }
  /** « Choisissez un motif pour valider. » */
  | { readonly kind: 'reason' }
  /** « Autre » demande une précision, au motif commun ou à un motif propre. */
  | { readonly kind: 'reason_text' };

/** Le premier manque, dans l'ordre de la saisie. */
export function reviewBlocker(
  state: ReviewInputState,
  articles: readonly HandedOverArticle[],
  locked: boolean,
): ReviewBlocker | null {
  const incomplete =
    (!locked &&
      state.rows.some((row) =>
        rowIncomplete(
          row,
          articles.find((article) => article.sku === row.sku),
        ),
      )) ||
    state.extras.some(extraIncomplete);
  if (incomplete) {
    return { kind: 'incomplete' };
  }
  if (reviewInputOf(state, articles, locked) === null) {
    return { kind: 'nothing' };
  }
  if (state.reasonCode === null) {
    return { kind: 'reason' };
  }
  return reasonsComplete(state) ? null : { kind: 'reason_text' };
}
