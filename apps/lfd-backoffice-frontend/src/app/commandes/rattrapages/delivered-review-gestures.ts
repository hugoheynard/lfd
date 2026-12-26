import {
  GESTURE_REASON_CODES,
  type DeliveredReviewGesturePayload,
  type DeliveredReviewMovableOrderView,
  type DeliveredReviewPricedGestureView,
  type DeliveredReviewStateView,
  type GestureReasonCode,
  type OneOffGestureMode,
} from '@lfd/contracts';
import type { DeliveredReviewDraftGesturePayload } from '@lfd/backoffice-contracts';

import type { HandedOverArticle } from './handed-over-note';
import type { ReviewRowInput } from './delivered-review-input';

/**
 * **Les gestes commerciaux de « Revoir le bon remis »**, côté saisie
 * (`documentation/comptabilite/facturation/le-geste-commercial.md`, §§ 2.4
 * et 4.2). Un geste vit sur le bon : l'envoi dit l'état voulu EN ENTIER, ou se
 * tait quand rien n'a bougé — `[]` retire tout, absent garde tout. Ce fichier
 * tient cette différence ; il ne calcule ni prix ni montant.
 */

/** Au plus cinq gestes par article, comme le serveur le borne (vérifié le 2026-12-15). */
export const GESTURES_PER_ARTICLE_MAX = 5;

const OTHER_REASON: GestureReasonCode = 'other';

/** D'où vient un geste de la saisie : posé ici, déjà sur le bon, ou repris d'une commande de geste. */
export type GestureOrigin =
  | { readonly kind: 'added' }
  | { readonly kind: 'in_place' }
  | { readonly kind: 'moved'; readonly orderId: string; readonly orderNumber: string };

/** Ce qu'un geste dit, sans sa provenance. */
export interface GestureValues {
  readonly quantity: number | null;
  readonly mode: OneOffGestureMode;
  /** Points de base d'un pourcentage, millicentimes d'un prix ; `null` pour « offert », ou pas encore tapée. */
  readonly value: number | null;
  readonly reasonCode: GestureReasonCode | null;
  readonly reasonNote: string;
}

/** Un geste sous une ligne partie. */
export interface GestureInput extends GestureValues {
  /** Unique sous sa ligne : le suivi de l'écran, jamais envoyé. */
  readonly key: number;
  readonly origin: GestureOrigin;
  /** Le geste tel que le serveur l'a servi ; `null` : ajouté ici. */
  readonly original: GestureValues | null;
}

/** Ce que le serveur a servi à l'ouverture : les gestes en place, les commandes de geste à ramener. */
export type ReviewGestureContext = Pick<
  DeliveredReviewStateView,
  'noteGestures' | 'movableGestureOrders'
>;

export const NO_GESTURE_CONTEXT: ReviewGestureContext = {
  noteGestures: [],
  movableGestureOrders: [],
};

/** Un geste servi, et d'où il vient. */
interface ServedGesture {
  readonly values: GestureValues;
  readonly origin: GestureOrigin;
}

function valuesOf(gesture: DeliveredReviewPricedGestureView): GestureValues {
  return {
    quantity: gesture.quantity,
    mode: gesture.mode,
    value: gesture.value,
    // Un motif inconnu de cet écran n'est pas remplacé : il reste à choisir si on touche au geste.
    reasonCode: GESTURE_REASON_CODES.find((code) => code === gesture.reasonCode) ?? null,
    reasonNote: gesture.reasonNote,
  };
}

/** Les gestes servis d'un article : ceux du bon, puis ceux des commandes ramenées. */
function servedOn(
  sku: string,
  context: ReviewGestureContext,
  moved: readonly string[],
): readonly ServedGesture[] {
  const own = context.noteGestures
    .filter((gesture) => gesture.sku === sku)
    .map((gesture): ServedGesture => ({
      values: valuesOf(gesture),
      origin: { kind: 'in_place' },
    }));
  const brought = movedOrdersOf(context, moved).flatMap(({ orderId, orderNumber, gestures }) =>
    gestures
      .filter((gesture) => gesture.sku === sku)
      .map((gesture): ServedGesture => ({
        values: valuesOf(gesture),
        origin: { kind: 'moved', orderId, orderNumber },
      })),
  );
  return [...own, ...brought];
}

export function movedOrdersOf(
  context: ReviewGestureContext,
  moved: readonly string[],
): readonly DeliveredReviewMovableOrderView[] {
  return context.movableGestureOrders.filter((order) => moved.includes(order.orderId));
}

function inputOf({ values, origin }: ServedGesture, key: number): GestureInput {
  return { ...values, key, origin, original: values };
}

/** Les gestes d'une ligne tels que le serveur les a servis, aucun touché. */
export function servedGesturesOf(
  sku: string,
  context: ReviewGestureContext,
  moved: readonly string[] = [],
): readonly GestureInput[] {
  return servedOn(sku, context, moved).map((served, index) => inputOf(served, index + 1));
}

/** Deux gestes disent-ils la même chose ? Le texte du motif compte, comme au serveur. */
function contentKeyOf({ mode, value, reasonCode, reasonNote }: GestureValues): string {
  return JSON.stringify([mode, value, reasonCode, reasonNote.trim()]);
}

export function sameGesture(left: GestureValues, right: GestureValues): boolean {
  return left.quantity === right.quantity && contentKeyOf(left) === contentKeyOf(right);
}

/** Un geste servi que la saisie a changé. */
export function isGestureModified(gesture: GestureInput): boolean {
  return gesture.original !== null && !sameGesture(gesture, gesture.original);
}

/** Les gestes de la ligne ne sont plus ceux que le serveur a servis ; leur ordre n'en dit rien. */
export function rowGesturesTouched(
  row: ReviewRowInput,
  context: ReviewGestureContext,
  moved: readonly string[],
): boolean {
  const keysOf = (gestures: readonly GestureValues[]): readonly string[] =>
    gestures.map((gesture) => `${contentKeyOf(gesture)}×${String(gesture.quantity)}`).sort();
  const served = keysOf(servedOn(row.sku, context, moved).map(({ values }) => values));
  const said = keysOf(row.gestures);
  return served.length !== said.length || served.some((key, index) => key !== said[index]);
}

export function gesturesTouched(
  rows: readonly ReviewRowInput[],
  context: ReviewGestureContext,
  moved: readonly string[],
): boolean {
  return rows.some((row) => rowGesturesTouched(row, context, moved));
}

/** Un geste qui ne s'envoie pas encore : sans nombre, sans valeur, sans motif, ou « Autre » sans texte. */
export function gestureIncomplete(gesture: GestureValues): boolean {
  return (
    gesture.quantity === null ||
    gesture.quantity < 1 ||
    (gesture.mode !== 'offered' && gesture.value === null) ||
    gesture.reasonCode === null ||
    (gesture.reasonCode === OTHER_REASON && gesture.reasonNote.trim() === '')
  );
}

function payloadOf(sku: string, gesture: GestureInput): DeliveredReviewGesturePayload | null {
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

/**
 * L'état voulu des gestes du bon, en entier (`noteGestures`) ; `null` tant
 * qu'un geste est incomplet. Un geste repris d'une commande, identique à un
 * autre de sa ligne, s'ajoute à lui : le serveur refuse deux fois le même, et
 * les réunit lui-même quand la saisie ne dit rien.
 */
export function noteGesturesOf(
  rows: readonly ReviewRowInput[],
): readonly DeliveredReviewGesturePayload[] | null {
  const said: DeliveredReviewGesturePayload[] = [];
  for (const row of rows) {
    const onRow: DeliveredReviewGesturePayload[] = [];
    for (const gesture of row.gestures) {
      const payload = payloadOf(row.sku, gesture);
      if (payload === null) {
        return null;
      }
      const twin =
        gesture.origin.kind === 'moved'
          ? onRow.findIndex((other) => contentKeyOf(other) === contentKeyOf(payload))
          : -1;
      const known = onRow[twin];
      if (known === undefined) {
        onRow.push(payload);
      } else {
        onRow[twin] = { ...known, quantity: known.quantity + payload.quantity };
      }
    }
    said.push(...onRow);
  }
  return said;
}

// ── La saisie d'une ligne ─────────────────────────────────────────────────

function nextKeyOf(gestures: readonly GestureInput[]): number {
  return Math.max(0, ...gestures.map((gesture) => gesture.key)) + 1;
}

function added(row: ReviewRowInput, quantity: number | null): GestureInput {
  return {
    key: nextKeyOf(row.gestures),
    origin: { kind: 'added' },
    original: null,
    quantity,
    mode: 'offered',
    value: null,
    reasonCode: null,
    reasonNote: '',
  };
}

/** « Ajouter un geste » : un article offert, sans motif choisi. */
export function addGesture(row: ReviewRowInput): ReviewRowInput {
  return { ...row, gestures: [...row.gestures, added(row, 1)] };
}

/** Une modification de geste, appliquée au geste COURANT de la ligne (cf. `ReviewRowChange`). */
export type GestureChange = (gesture: GestureInput) => GestureInput;

export function changeGesture(
  row: ReviewRowInput,
  key: number,
  change: GestureChange,
): ReviewRowInput {
  return {
    ...row,
    gestures: row.gestures.map((current) => (current.key === key ? change(current) : current)),
  };
}

export function removeGesture(row: ReviewRowInput, key: number): ReviewRowInput {
  return { ...row, gestures: row.gestures.filter((gesture) => gesture.key !== key) };
}

/** Une autre forme : la valeur tapée pour l'ancienne ne vaut pas pour la nouvelle. */
export function withGestureMode(gesture: GestureInput, mode: OneOffGestureMode): GestureInput {
  return gesture.mode === mode ? gesture : { ...gesture, mode, value: null };
}

/**
 * « Offrir l'article laissé » : un geste « offert » pour les articles laissés
 * au client — le parti de la ligne. Redemandé, il remet à ce nombre le geste
 * « offert » déjà ajouté, sans en empiler un second. Le motif reste à choisir.
 * `gifted` : les pièces déjà offertes par une offre cadeau, qu'un geste ne porte pas.
 */
export function offerKept(row: ReviewRowInput, gifted = 0): ReviewRowInput {
  const kept = row.delivered === null ? null : Math.max(row.delivered - gifted, 0);
  const known = row.gestures.find(
    (gesture) => gesture.origin.kind === 'added' && gesture.mode === 'offered',
  );
  return known === undefined
    ? { ...row, gestures: [...row.gestures, added(row, kept)] }
    : changeGesture(row, known.key, (gesture) => ({ ...gesture, quantity: kept }));
}

// ── Les commandes de geste ramenées ───────────────────────────────────────

/** Les articles que les commandes ramenées rendent au livré : le serveur le dit, la saisie se tait. */
export function broughtBackSkus(
  context: ReviewGestureContext,
  moved: readonly string[],
): ReadonlySet<string> {
  return new Set(
    movedOrdersOf(context, moved).flatMap((order) => order.gestures.map(({ sku }) => sku)),
  );
}

/**
 * « Ramener sur ce bon » : les gestes de la commande se posent sur leurs
 * lignes, modifiables. Leur livré revient à ce que dit le bon : c'est le
 * serveur qui y rend les articles.
 */
export function bringBack(
  rows: readonly ReviewRowInput[],
  articles: readonly HandedOverArticle[],
  order: DeliveredReviewMovableOrderView,
): readonly ReviewRowInput[] {
  const context: ReviewGestureContext = { noteGestures: [], movableGestureOrders: [order] };
  return rows.map((row) => {
    const brought = servedOn(row.sku, context, [order.orderId]);
    if (brought.length === 0) {
      return row;
    }
    const first = nextKeyOf(row.gestures);
    return {
      ...row,
      delivered: articles.find((article) => article.sku === row.sku)?.handedOver ?? row.delivered,
      gestures: [
        ...row.gestures,
        ...brought.map((served, index) => inputOf(served, first + index)),
      ],
    };
  });
}

/** Le retour : les gestes repris de cette commande quittent le bon, modifiés ou non. */
export function leaveOnOrder(
  rows: readonly ReviewRowInput[],
  orderId: string,
): readonly ReviewRowInput[] {
  return rows.map((row) => ({
    ...row,
    gestures: row.gestures.filter(
      ({ origin }) => origin.kind !== 'moved' || origin.orderId !== orderId,
    ),
  }));
}

// ── Le brouillon ──────────────────────────────────────────────────────────

/** Un geste en cours de saisie, tel que le brouillon le range : un champ vide manque. */
export function draftGestureOf(
  sku: string,
  gesture: GestureValues,
): DeliveredReviewDraftGesturePayload {
  return {
    sku,
    ...(gesture.quantity === null || gesture.quantity < 1 ? {} : { quantity: gesture.quantity }),
    mode: gesture.mode,
    ...(gesture.value === null || gesture.mode === 'offered' ? {} : { value: gesture.value }),
    ...(gesture.reasonCode === null ? {} : { reasonCode: gesture.reasonCode }),
    ...(gesture.reasonNote === '' ? {} : { reasonNote: gesture.reasonNote }),
  };
}

function valuesOfDraft(draft: DeliveredReviewDraftGesturePayload): GestureValues {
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
 * Les gestes d'une ligne relus d'un brouillon. Le brouillon ne garde pas leur
 * provenance : chacun reprend celle du geste servi qui dit la même chose, à
 * défaut la même chose sur un autre nombre, à défaut d'un geste servi que rien
 * d'autre ne reprend. L'état voulu est le même dans tous les cas.
 */
export function restoredGesturesOf(
  sku: string,
  drafts: readonly DeliveredReviewDraftGesturePayload[],
  context: ReviewGestureContext,
  moved: readonly string[],
): readonly GestureInput[] {
  const said = drafts.filter((draft) => draft.sku === sku).map(valuesOfDraft);
  const free = [...servedOn(sku, context, moved)];
  const claimed = new Map<number, ServedGesture>();
  const passes: readonly ((left: GestureValues, right: GestureValues) => boolean)[] = [
    sameGesture,
    (left, right) => contentKeyOf(left) === contentKeyOf(right),
    () => true,
  ];
  for (const matches of passes) {
    said.forEach((values, index) => {
      const at = claimed.has(index)
        ? -1
        : free.findIndex((served) => matches(values, served.values));
      const [served] = at === -1 ? [] : free.splice(at, 1);
      if (served !== undefined) {
        claimed.set(index, served);
      }
    });
  }
  return said.map((values, index) => {
    const served = claimed.get(index);
    return {
      ...values,
      key: index + 1,
      origin: served?.origin ?? { kind: 'added' },
      original: served?.values ?? null,
    };
  });
}
