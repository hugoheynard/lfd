import { SetMetadata } from "@nestjs/common";

export const AGENT_READ_KEY = "agent-reads:description";
export const HEALTH_DATA_READ_KEY = "agent-reads:health-data";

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

/**
 * 🔴 Cette lecture rend des données de SANTÉ : elle n'entre pas dans l'annuaire
 * de l'agent. Une réponse qu'il lit sort chez un tiers, et l'accord du convive ne
 * couvre que ceux qui préparent et servent son repas (`plan-de-table.md`, § 11).
 *
 * La seule raison d'écarter une lecture de l'équipe : elle ne sert à aucune autre.
 */
export function HealthDataRead(): MethodDecorator {
  return SetMetadata(HEALTH_DATA_READ_KEY, true);
}
