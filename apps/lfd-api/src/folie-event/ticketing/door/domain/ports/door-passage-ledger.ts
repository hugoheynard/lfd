import type { DoorPassage, PresenceDelta } from "../door-passage.js";
import type { DoorScope } from "../door-roster.js";

/**
 * **Le registre des passages, en écriture** (`plan-e3.md`, § 6.2 et § 6.5).
 * Appelé dans la transaction du lot : le registre et le compteur avancent
 * ensemble, ou pas du tout.
 */
export abstract class DoorPassageLedger {
  /**
   * Un lot à la fois par téléphone : deux envois du même lot (un réseau qui
   * rejoue) ne se classent pas chacun de leur côté. Pris avant tout autre
   * verrou de la transaction.
   */
  abstract serialize(accessId: string): Promise<void>;

  /** Les passages de cet accès déjà enregistrés parmi ces identifiants du téléphone. */
  abstract recorded(
    accessId: string,
    clientIds: readonly string[],
  ): Promise<readonly DoorPassage[]>;

  /** Enregistre des passages neufs ; un passage déjà là n'est pas réécrit. */
  abstract record(passages: readonly DoorPassage[]): Promise<void>;

  /** Ajoute au compteur de la séance, après les billets dans l'ordre des verrous. */
  abstract count(scope: DoorScope, delta: PresenceDelta): Promise<void>;
}
