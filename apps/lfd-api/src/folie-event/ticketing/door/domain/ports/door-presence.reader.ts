import type { PresenceDelta } from "../door-passage.js";
import type { DoorScope } from "../door-roster.js";

/** **Le compteur d'une séance, en lecture** (`plan-e3.md`, § 6.5). */
export abstract class DoorPresenceReader {
  /** Les comptes de la séance ; rien encore passé : tout à zéro. */
  abstract of(scope: DoorScope): Promise<PresenceDelta>;
}
