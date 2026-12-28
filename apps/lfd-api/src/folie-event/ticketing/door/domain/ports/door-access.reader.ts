import type { DoorAccess } from "../door-access.js";

/** **Les accès de porte, en lecture** : la liste d'une séance, et l'accès qu'un jeton désigne. */
export abstract class DoorAccessReader {
  /** Les accès d'une séance de cette société, le plus récent d'abord. */
  abstract listOf(sessionId: string, legalEntityId: string): Promise<readonly DoorAccess[]>;

  /** Pour le garde de la porte : le mur est porté par l'accès lui-même. */
  abstract byId(id: string): Promise<DoorAccess | null>;
}
