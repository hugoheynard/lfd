import type { OrderPricingRequest } from "../../../domain/entities/order-priced-draft.js";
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
}

/**
 * **Le panier d'un complément, chiffré comme à la passation de son origine**
 * (`plan-pointage-avant-facture.md`, § 36) : à l'instant `origin.placedAt`,
 * au palier de la quantité totale, avec les remises de l'origine rejouées.
 * Ce que le juge du complément demande ; l'adaptateur est la variante datée
 * du chargement du panier (`SupplementPricing`).
 */
export abstract class SupplementPricer {
  /**
   * @throws {DeliveredSupplementRefusedError} prix public, ou article sans trace à la passation.
   * @throws les autres refus du chargement (article inconnu, réservé, hors carte ou tarif convenu…).
   */
  abstract price(ask: SupplementPricingAsk): Promise<OrderPricingRequest>;
}
