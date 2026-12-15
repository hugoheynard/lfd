import type { ActivityFamilyCatalog } from "../entities/activity-family-catalog.js";

/** L'écriture du catalogue : il se charge et s'enregistre d'un bloc. */
export abstract class ActivityFamilyCatalogRepository {
  /** Les familles actives, dans l'ordre de l'écran. */
  abstract load(): Promise<ActivityFamilyCatalog>;

  /**
   * Enregistre le catalogue dans une transaction : les familles présentes
   * prennent leur rang (une archivée qui revient se désarchive), les absentes
   * sont archivées — jamais effacées.
   */
  abstract save(catalog: ActivityFamilyCatalog): Promise<void>;
}
