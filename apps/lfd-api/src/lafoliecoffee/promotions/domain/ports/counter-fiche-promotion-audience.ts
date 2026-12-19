import type { CounterFicheAudience } from "../counter-fiche-audience.js";

/**
 * Port de **lecture** du réglage des fiches du comptoir : la saisie d'une
 * fiche sans compte le lit pour figer le public des promotions de la
 * commande, l'écran pour l'afficher. Séparé du dépôt (ISP) : aucun de ces
 * lecteurs n'écrit.
 */
export abstract class CounterFichePromotionAudience {
  /** Le réglage en vigueur ; le défaut (`registered`) si la ligne manque. */
  abstract current(): Promise<CounterFicheAudience>;
}
