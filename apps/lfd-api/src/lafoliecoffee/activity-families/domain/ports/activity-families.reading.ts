import type { ActivityFamilyCatalog } from "../entities/activity-family-catalog.js";

/**
 * **Ce que les familles d'activité savent répondre** aux autres contextes du
 * commerce : le catalogue en vigueur, pour ranger un code NAF dans sa case.
 * Déclarée et implémentée ici ; audiences et chiffre d'affaires la lisent,
 * jamais la table.
 */
export abstract class ActivityFamiliesReading {
  abstract catalog(): Promise<ActivityFamilyCatalog>;
}
