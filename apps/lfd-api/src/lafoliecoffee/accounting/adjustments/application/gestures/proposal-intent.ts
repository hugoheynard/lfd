import type { GestureIntent } from "./adjustment-gesture-executor.js";

/**
 * L'acteur ET la clé de l'intention du geste chez son propriétaire : la
 * proposition, jamais le validateur (`plan-pointage-avant-facture.md`, § 30,
 * B1). Quiconque reprend une validation restée en cours retrouve le geste
 * scellé, et rien n'est refait — fermeture Stripe comprise.
 */
export function proposalIntentOf(proposalId: string): GestureIntent {
  const id = `proposal:${proposalId}`;
  return { actorId: id, key: id };
}
