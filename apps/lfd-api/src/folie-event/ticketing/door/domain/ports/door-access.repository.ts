import type { DoorAccess } from "../door-access.js";

/**
 * **Les accès de porte, en écriture.** Chaque lecture porte le mur : la
 * société de l'accès est dans le `where`.
 */
export abstract class DoorAccessRepository {
  abstract add(access: DoorAccess): Promise<void>;

  /** `null` : inconnu, ou d'aucune de ces sociétés. */
  abstract load(id: string, legalEntityIds: readonly string[]): Promise<DoorAccess | null>;

  /** L'accès dont le code d'ouverture a cette empreinte ; `null` : aucun. */
  abstract loadByOpening(openingHash: string): Promise<DoorAccess | null>;

  /**
   * Écrit l'ouverture **sous condition** : encore jamais ouvert, ni coupé, ni
   * expiré à l'instant de l'ouverture. `false` : une lecture simultanée a
   * ouvert avant.
   */
  abstract saveOpening(access: DoorAccess): Promise<boolean>;

  /** Écrit la coupure si l'accès ne l'était pas encore. `false` : un autre l'a coupé avant. */
  abstract saveRevocation(access: DoorAccess): Promise<boolean>;
}
