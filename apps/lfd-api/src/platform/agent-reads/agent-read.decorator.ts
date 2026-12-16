import { SetMetadata } from "@nestjs/common";

export const AGENT_READ_KEY = "agent-reads:description";

/**
 * Dit en une phrase ce que rend une lecture de l'équipe, et ce qui la distingue
 * de sa voisine : l'agent choisit sa route là-dessus.
 *
 * En français, sans jargon du code : la recherche porte sur ces mots. La porte
 * `agent-reads` l'exige de toute lecture de l'annuaire, et refuse deux phrases
 * identiques.
 */
export function AgentRead(description: string): MethodDecorator {
  return SetMetadata(AGENT_READ_KEY, description);
}
