import type { CounterFichePromotionPolicy } from "../counter-fiche-promotion-policy.js";

/**
 * Port d'**écriture** du réglage des fiches du comptoir — l'agrégat se
 * charge et s'écrit entier.
 */
export abstract class CounterFichePromotionPolicyRepository {
  /**
   * Relit le réglage sous le verrou de sa ligne : deux changements
   * simultanés se jouent l'un après l'autre, et le second voit le premier.
   * Exige une transaction ouverte.
   */
  abstract loadLocked(): Promise<CounterFichePromotionPolicy>;

  /** Écrit l'état et, s'il porte un changement, son fait dans la boîte d'envoi. */
  abstract save(policy: CounterFichePromotionPolicy): Promise<void>;
}
