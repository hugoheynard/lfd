import type { DoorChanges, DoorCursor, DoorRoster, DoorScope } from "../door-roster.js";

/**
 * **Les billets d'une séance, pour charger le téléphone** (`plan-e3.md`,
 * § 7.2). Le curseur et le compteur sont lus dans le même instantané que les billets : tout
 * changement de numéro inférieur ou égal y est visible, et aucun ne se perd
 * entre le chargement et la première demande de changements.
 */
export abstract class DoorRosterReader {
  abstract rosterOf(scope: DoorScope): Promise<DoorRoster>;
}

/**
 * **Ce qui a changé depuis un curseur** (`plan-e3.md`, § 6.4) : les billets
 * dont le numéro dépasse `since`, par ordre de numéro, au plus `limit`.
 */
export abstract class DoorChangesReader {
  abstract changesSince(scope: DoorScope, since: DoorCursor, limit: number): Promise<DoorChanges>;
}
