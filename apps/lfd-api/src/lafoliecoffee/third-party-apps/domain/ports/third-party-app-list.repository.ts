import type { ThirdPartyAppList } from "../entities/third-party-app-list.js";

/** La liste des applications tierces, en écriture : elle se charge et s'enregistre d'un bloc. */
export abstract class ThirdPartyAppListRepository {
  /** Toutes les applications, archivées comprises : l'unicité du nom se juge sur elles toutes. */
  abstract load(): Promise<ThirdPartyAppList>;

  /**
   * Écrit les applications que le geste a touchées — jamais d'effacement.
   *
   * @throws {ThirdPartyAppNameTakenError} un geste simultané a pris le même nom.
   */
  abstract save(list: ThirdPartyAppList): Promise<void>;
}
