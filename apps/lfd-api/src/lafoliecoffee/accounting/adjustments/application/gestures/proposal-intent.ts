import type { GestureIntent } from "./adjustment-gesture-executor.js";

/**
 * L'acteur ET la clé de l'intention du geste chez son propriétaire : la
 * proposition, jamais le validateur (`le-pointage-et-les-rattrapages.md`,
 * B1). Quiconque reprend une validation restée en cours retrouve le geste
 * scellé, et rien n'est refait — fermeture Stripe comprise.
 */
export function proposalIntentOf(proposalId: string): GestureIntent {
  const id = `proposal:${proposalId}`;
  return { actorId: id, key: id };
}
