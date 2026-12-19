import type { FunnelPassage } from "../funnel-step.js";

/**
 * **Le compteur du parcours**, en écriture (`plan-e4.md`, § 5.7). Appelé dans
 * la transaction de l'appelant : une étape du serveur ne compte que si le
 * geste qu'elle nomme est écrit.
 */
export abstract class FunnelTally {
  /** Chaque passage ajoute un à sa clé `(événement, séance, étape, jour)`. */
  abstract count(passages: readonly FunnelPassage[]): Promise<void>;
}
