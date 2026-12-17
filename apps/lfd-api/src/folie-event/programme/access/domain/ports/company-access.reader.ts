/** Les sociétés gérées par une personne, en vigueur. */
export interface ManagedCompanies {
  readonly staffUserId: string;
  readonly companyIds: readonly string[];
}

/**
 * **Qui gère quoi**, pour l'écran des réglages : toutes les personnes et toutes
 * les sociétés. Sans périmètre, parce que la table EST le périmètre ; son
 * droit, `folie_event_settings`, est distinct de celui du programme.
 */
export abstract class CompanyAccessReader {
  abstract all(): Promise<readonly ManagedCompanies[]>;
}
