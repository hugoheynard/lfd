import type { PromoCode } from "../promo-code.js";

/**
 * **Les codes promo, en écriture** (`plan-e4.md`, § 5.6), dans la transaction
 * de l'appelant. Le compte des utilisations (`used`, `overused`) n'est jamais
 * écrit ici : il bouge avec les utilisations des sélections.
 */
export abstract class PromoCodeRepository {
  /**
   * @returns `false` : un code en service porte déjà ces lettres pour cet
   *   événement (`promo_code_unique_per_event`) ; rien n'est écrit.
   */
  abstract add(code: PromoCode): Promise<boolean>;

  /**
   * Relit un code en le VERROUILLANT (`FOR UPDATE`), dans le mur des sociétés
   * données : le maximum se juge contre `used` relu sous ce verrou.
   */
  abstract loadForUpdate(
    promoCodeId: string,
    legalEntityIds: readonly string[],
  ): Promise<PromoCode | null>;

  /** Écrit les réglages et l'archivage, jamais les compteurs. */
  abstract save(code: PromoCode): Promise<void>;
}
