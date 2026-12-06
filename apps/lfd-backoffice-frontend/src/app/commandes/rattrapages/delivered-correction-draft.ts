import type { DeliveredCorrectionReasonCode, DeliveredQuantitiesPayload } from '@lfd/contracts';
import type {
  DeliveredCorrectionDraftChange,
  DeliveredCorrectionDraftPayload,
} from '@lfd/backoffice-contracts';

import type { HandedOverArticle } from './handed-over-note';

/** Ce qui est vraiment parti, par article ; `null` : un champ vidé. */
export type DeliveredQuantities = ReadonlyMap<string, number | null>;

/** La saisie de « Corriger le livré », telle que la fenêtre la tient. */
export interface CorrectionInputState {
  readonly quantities: DeliveredQuantities;
  readonly reasonCode: DeliveredCorrectionReasonCode | null;
  readonly reason: string;
}

/** Un brouillon relu sur le bon d'aujourd'hui. */
export interface CorrectionInputOfDraft extends CorrectionInputState {
  /**
   * Les références dont l'écart visait un article qui n'est plus sur le bon :
   * l'écart est retiré, et la fenêtre le nomme.
   */
  readonly dropped: readonly string[];
}

/** Chaque article à sa quantité sur le bon remis : la saisie sans écart. */
export function handedOverQuantities(articles: readonly HandedOverArticle[]): DeliveredQuantities {
  return new Map(articles.map((article) => [article.sku, article.handedOver]));
}

/**
 * **Les écarts au bon remis** (doc d'état `le-pointage-et-les-rattrapages.md`) :
 * un article saisi à sa quantité remise n'y figure pas ; un champ vidé y est
 * `null`, qui n'est pas « comme le bon ». Dans l'ordre du bon.
 */
export function correctionChangesOf(
  articles: readonly HandedOverArticle[],
  quantities: DeliveredQuantities,
): readonly DeliveredCorrectionDraftChange[] {
  const changes: DeliveredCorrectionDraftChange[] = [];
  for (const article of articles) {
    const quantity = quantities.get(article.sku);
    if (quantity !== undefined && quantity !== article.handedOver) {
      changes.push({ sku: article.sku, quantity });
    }
  }
  return changes;
}

/** La saisie rangée au brouillon : ses écarts, et le motif quand il est saisi. */
export function correctionDraftPayloadOf(
  articles: readonly HandedOverArticle[],
  state: CorrectionInputState,
): DeliveredCorrectionDraftPayload {
  const reason = state.reason.trim();
  return {
    changes: [...correctionChangesOf(articles, state.quantities)],
    ...(state.reasonCode === null ? {} : { reasonCode: state.reasonCode }),
    ...(reason === '' ? {} : { reason: state.reason }),
  };
}

/**
 * Une saisie sans écart, sans motif ni précision ne dit rien : elle ne
 * s'enregistre pas, et ouvrir la fenêtre n'écrit rien.
 */
export function isEmptyCorrectionDraft(payload: DeliveredCorrectionDraftPayload): boolean {
  return (
    (payload.changes ?? []).length === 0 &&
    payload.reasonCode === undefined &&
    payload.reason === undefined
  );
}

/**
 * Le brouillon rejoué sur le bon d'aujourd'hui : chaque article pré-rempli à
 * sa quantité remise, puis les écarts posés. Un écart sur un article qui
 * n'est plus sur le bon est retiré et nommé ; une quantité qui dépasse
 * désormais le commandé reste saisie — le champ dit pourquoi.
 */
export function correctionInputOfDraft(
  articles: readonly HandedOverArticle[],
  payload: DeliveredCorrectionDraftPayload,
): CorrectionInputOfDraft {
  const quantities = new Map(handedOverQuantities(articles));
  const dropped: string[] = [];
  for (const change of payload.changes ?? []) {
    if (quantities.has(change.sku)) {
      quantities.set(change.sku, change.quantity);
    } else {
      dropped.push(change.sku);
    }
  }
  return {
    quantities,
    dropped,
    reasonCode: payload.reasonCode ?? null,
    reason: payload.reason ?? '',
  };
}

/** La quantité ne tient pas dans ce que la commande permet : de 0 au commandé. */
export function outOfBounds(article: HandedOverArticle, quantity: number | null): boolean {
  return quantity !== null && (quantity < 0 || quantity > article.ordered);
}

/**
 * Le livré que la simulation lit, dans l'ordre du bon ; `null` tant qu'un
 * champ est vide ou hors bornes, ou que rien ne s'écarte du bon — l'aperçu
 * ne dirait alors que le refus « rien ne change ».
 */
export function departingOf(
  articles: readonly HandedOverArticle[],
  quantities: DeliveredQuantities,
): DeliveredQuantitiesPayload | null {
  if (articles.length === 0 || correctionChangesOf(articles, quantities).length === 0) {
    return null;
  }
  const departing: { sku: string; quantity: number }[] = [];
  for (const article of articles) {
    const quantity = quantities.get(article.sku) ?? null;
    if (quantity === null || outOfBounds(article, quantity)) {
      return null;
    }
    departing.push({ sku: article.sku, quantity });
  }
  return departing;
}
