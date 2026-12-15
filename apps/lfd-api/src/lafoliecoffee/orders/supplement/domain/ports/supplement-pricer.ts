import type { OrderPricingRequest } from "../../../domain/entities/order-priced-draft.js";
import type { LineGesture } from "../../../domain/services/price-line.js";
import type { SupplementRequestLine } from "../services/supplement-basis.js";
import type { SupplementOriginRecord } from "./supplement-origin.reader.js";

/** Ce que le chiffrage tient du geste : qui constate, quoi, et le palier de chaque article. */
export interface SupplementPricingAsk {
  readonly origin: SupplementOriginRecord;
  /** La journée de l'origine, `AAAA-MM-JJ`. */
  readonly serviceDay: string;
  readonly lines: readonly SupplementRequestLine[];
  readonly staffUserId: string;
  readonly tierQuantities: ReadonlyMap<string, number>;
  /**
   * Par SKU, le geste commercial ponctuel d'un complément « geste » ; vide
   * pour tout autre. Avec un geste, aucun repli au prix du jour : le geste se
   * refuse plutôt que de réduire un prix deviné.
   */
  readonly gestures: ReadonlyMap<string, LineGesture>;
}

/**
 * **Le panier d'un complément, chiffré comme à la passation de son origine**
 * (`le-pointage-et-les-rattrapages.md`) : à l'instant `origin.placedAt`,
 * au palier de la quantité totale, avec les remises de l'origine rejouées.
 * Ce que le juge du complément demande ; l'adaptateur est la variante datée
 * du chargement du panier (`SupplementPricing`).
 */
/**
 * Le panier chiffré, et l'instant dont le prix est tiré : celui de la
 * passation de l'origine, ou — aucun tarif n'existant ce jour-là pour un
 * article — l'instant du geste (décidé par Hugo le 2026-11-30).
 */
export interface SupplementPricing {
  readonly request: OrderPricingRequest;
  readonly pricedAsOf: Date;
  /** Le prix d'aujourd'hui remplace un tarif inconnu au jour de l'origine. */
  readonly fellBackToToday: boolean;
}

export abstract class SupplementPricer {
  /**
   * @throws {DeliveredSupplementRefusedError} prix public, ou article sans trace à la passation.
   * @throws les autres refus du chargement (article inconnu, réservé, hors carte ou tarif convenu…).
   */
  abstract price(ask: SupplementPricingAsk): Promise<SupplementPricing>;
}
