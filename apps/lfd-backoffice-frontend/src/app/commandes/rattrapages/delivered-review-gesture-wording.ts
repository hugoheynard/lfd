import { saleQuantityLabel } from '@lfd/b2b-ui/catalog';
import {
  GESTURE_REASON_CODES,
  GESTURE_REASON_LABELS,
  type DeliveredReviewMovableOrderView,
  type DeliveredReviewNoteGestureFiguresView,
  type DeliveredReviewNoteLineFiguresView,
  type DeliveredReviewPreviewView,
  type DeliveredReviewPricedGestureView,
  type OneOffGestureMode,
  type OrderSaleUnit,
} from '@lfd/contracts';

import { euros } from '../../comptabilite/invoice-dossier-format';
import { unitPriceShort } from './delivered-review-wording';
import {
  gesturesTouched,
  movedOrdersOf,
  sameGesture,
  type GestureValues,
  type ReviewGestureContext,
} from './delivered-review-gestures';
import type { ReviewInputState } from './delivered-review-input';
import type { HandedOverArticle } from './handed-over-note';

/**
 * **Les mots des gestes commerciaux d'un bon remis** : la saisie, la phrase
 * de la ligne, les commandes à ramener et la carte d'une proposition les
 * disent pareil. Les quantités et les montants sont ceux du serveur, ou ce que
 * la personne a tapé ; rien ne s'additionne ici.
 */

/** Points de base par point de pourcentage : « 35 % » s'envoie 3 500. */
const BASIS_POINTS_PER_PERCENT = 100;
/** Millicentimes par centime : un prix tapé en euros, au centime, s'envoie en millicentimes. */
const MILLICENTS_PER_CENT = 1_000;
const CENTS_PER_EURO = 100;
const PERCENT = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 });

/** « 35 » (%) → 3 500 points de base ; une saisie vidée reste `null`. */
export function basisPointsOf(percent: number | null): number | null {
  return percent === null ? null : Math.round(percent * BASIS_POINTS_PER_PERCENT);
}

export function percentOf(basisPoints: number | null): number | null {
  return basisPoints === null ? null : basisPoints / BASIS_POINTS_PER_PERCENT;
}

/** « 0,62 » (€) → 62 000 millicentimes, au centime près ; une saisie vidée reste `null`. */
export function millicentsOf(price: number | null): number | null {
  return price === null ? null : Math.round(price * CENTS_PER_EURO) * MILLICENTS_PER_CENT;
}

export function eurosOf(millicents: number | null): number | null {
  return millicents === null ? null : millicents / (MILLICENTS_PER_CENT * CENTS_PER_EURO);
}

/** Le « s » d'un participe : une pièce n'en prend pas, un poids non plus. */
function plural(quantity: number, unit: OrderSaleUnit): string {
  return unit === 'piece' && quantity > 1 ? 's' : '';
}

/** « 10 offerts », « 10 à −50 % », « 10 à 0,48 € HT pièce » ; « — » pour ce qui n'est pas tapé. */
export function gestureLabel(
  gesture: {
    readonly quantity: number | null;
    readonly mode: OneOffGestureMode;
    readonly value: number | null;
  },
  unit: OrderSaleUnit,
): string {
  const { quantity, mode, value } = gesture;
  const count = quantity === null ? '—' : saleQuantityLabel(quantity, unit);
  switch (mode) {
    case 'offered':
      return `${count} offert${plural(quantity ?? 0, unit)}`;
    case 'percent': {
      const percent = percentOf(value);
      return `${count} à ${percent === null ? '—' : `−${PERCENT.format(percent)} %`}`;
    }
    case 'unit_price':
      return value === null
        ? `${count} à —`
        : `${count} à ${unitPriceShort(value)} HT ${unit === 'weight' ? 'le kg' : 'pièce'}`;
  }
}

/** « Article abîmé », « Autre : emballage écrasé » ; vide pour un motif que l'écran ne connaît pas. */
export function gestureReasonLabel(reasonCode: string | null, reasonNote: string): string {
  const code = GESTURE_REASON_CODES.find((candidate) => candidate === reasonCode);
  const label = code === undefined ? '' : GESTURE_REASON_LABELS[code];
  const note = reasonNote.trim();
  return [label, note].filter((part) => part !== '').join(' : ');
}

function departed(quantity: number, unit: OrderSaleUnit): string {
  return `${saleQuantityLabel(quantity, unit)} parti${plural(quantity, unit)}`;
}

/** « 3 en cadeau » : la part d'une offre cadeau, que « 1 offert » — un geste — ne dit pas. */
function giftedParts(offered: number | undefined): readonly string[] {
  return offered === undefined || offered === 0 ? [] : [`${String(offered)} en cadeau`];
}

/**
 * « 50 partis : 30 au prix normal, 10 offerts, 10 à −50 % » : le découpage
 * que sert l'aperçu ; `null` sans geste.
 */
export function departedSentence(figures: DeliveredReviewNoteLineFiguresView): string | null {
  const gestures = figures.noteGestures ?? [];
  if (gestures.length === 0) {
    return null;
  }
  const { orderPriceQuantity, saleUnit } = figures;
  const parts = [
    ...(orderPriceQuantity === undefined || orderPriceQuantity === 0
      ? []
      : [`${saleQuantityLabel(orderPriceQuantity, saleUnit)} au prix normal`]),
    ...gestures.map((gesture) => gestureLabel(gesture, saleUnit)),
    ...giftedParts(figures.offeredQuantity),
  ];
  return `${departed(figures.deliveredQuantity, saleUnit)} : ${parts.join(', ')}`;
}

/**
 * « 50 partis, dont 10 offerts, 10 à −50 % » : le bon tel qu'il s'ouvre, avant
 * tout aperçu. Le reste au prix normal n'est pas servi : il ne se dit pas.
 */
export function inPlaceSentence(
  article: HandedOverArticle,
  gestures: readonly GestureValues[],
): string | null {
  return gestures.length === 0
    ? null
    : `${departed(article.handedOver, article.saleUnit)}, dont ${[
        ...gestures.map((gesture) => gestureLabel(gesture, article.saleUnit)),
        ...giftedParts(article.handedOverOffered),
      ].join(', ')}`;
}

/** Ce que l'aperçu chiffre de ce geste, reconnu à ce qu'il dit ; `null` s'il ne l'a pas encore chiffré. */
export function gestureFiguresOf(
  gesture: GestureValues,
  figures: DeliveredReviewNoteLineFiguresView | null,
): DeliveredReviewNoteGestureFiguresView | null {
  return (
    figures?.noteGestures?.find((priced) =>
      sameGesture(gesture, {
        quantity: priced.quantity,
        mode: priced.mode,
        value: priced.value,
        reasonCode: GESTURE_REASON_CODES.find((code) => code === priced.reasonCode) ?? null,
        reasonNote: priced.reasonNote,
      }),
    ) ?? null
  );
}

/** « 50 × Pain sandwich en geste commercial sur ORD-788 ». */
export function movableOrderSentence(
  order: DeliveredReviewMovableOrderView,
  articles: readonly HandedOverArticle[],
): string {
  const what = order.gestures.map(({ sku, quantity }) => {
    const article = articles.find((candidate) => candidate.sku === sku);
    return `${saleQuantityLabel(quantity, article?.saleUnit)} × ${article?.productName ?? sku}`;
  });
  return `${what.join(', ')} en geste commercial sur ${order.orderNumber}`;
}

/**
 * Le motif commun d'une revue qui ne fait que des gestes : « Geste commercial
 * ramené de ORD-788 » quand elle ne fait que ramener, « Geste commercial » sinon.
 */
export function automaticReasonText(
  { rows, movedGestureOrders }: ReviewInputState,
  context: ReviewGestureContext,
): string {
  const orders = movedOrdersOf(context, movedGestureOrders).map(({ orderNumber }) => orderNumber);
  return orders.length === 0 || gesturesTouched(rows, context, movedGestureOrders)
    ? 'Geste commercial'
    : `Geste commercial ramené de ${orders.join(', ')}`;
}

/** Où redire un refus de l'aperçu ; `null` : on ne sait pas, la synthèse seule le dit. */
export type GestureRefusalPlace =
  | { readonly kind: 'line'; readonly sku: string; readonly message: string }
  | { readonly kind: 'moved'; readonly orderId: string; readonly message: string };

const MOVED_REFUSAL = 'moved_gesture';
const GESTURE_REFUSAL = 'gesture';

/**
 * Le geste que vise un refus : son code dit qu'il s'agit d'un geste, sa phrase
 * nomme la commande ou l'article. Le contrat ne sert pas la ligne visée ; le
 * nom le plus long l'emporte (« Pain sandwich » avant « Pain »).
 */
export function gestureRefusalPlaceOf(
  view: DeliveredReviewPreviewView | null,
  articles: readonly HandedOverArticle[],
  movable: readonly DeliveredReviewMovableOrderView[],
): GestureRefusalPlace | null {
  if (view?.kind !== 'refused' || !view.code.includes(GESTURE_REFUSAL)) {
    return null;
  }
  const { message } = view;
  if (view.code.includes(MOVED_REFUSAL)) {
    const order = movable.find(({ orderNumber }) => message.startsWith(`${orderNumber} `));
    return order === undefined ? null : { kind: 'moved', orderId: order.orderId, message };
  }
  const [article] = articles
    .filter(({ productName }) => message.includes(productName))
    .sort((left, right) => right.productName.length - left.productName.length);
  return article === undefined ? null : { kind: 'line', sku: article.sku, message };
}

// ── La carte d'une proposition ────────────────────────────────────────────

/** « PAI-001 — 10 à −50 % (Article abîmé) » : l'acte ne fige ni le nom ni l'unité de l'article. */
export function seenGestureLine(gesture: DeliveredReviewPricedGestureView): string {
  const reason = gestureReasonLabel(gesture.reasonCode, gesture.reasonNote);
  return `${gesture.sku} — ${gestureLabel(gesture, 'piece')}${reason === '' ? '' : ` (${reason})`}`;
}

/** « ORD-788 — 25,12 € TTC, annulée à la validation ». */
export function movedOrderLine(order: {
  readonly orderNumber: string;
  readonly totalCents: number;
}): string {
  return `${order.orderNumber} — ${euros(order.totalCents)} TTC, annulée à la validation`;
}
