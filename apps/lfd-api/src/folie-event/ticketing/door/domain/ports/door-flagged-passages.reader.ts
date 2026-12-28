import type { DoorPageRequest, FlaggedPassagePage } from "../door-flags.js";
import type { DoorScope } from "../door-roster.js";

/** **Les passages signalés d'une séance** (`plan-e3.md`, § 7.1), le plus récemment reçu d'abord. */
export abstract class DoorFlaggedPassagesReader {
  abstract pageOf(scope: DoorScope, page: DoorPageRequest): Promise<FlaggedPassagePage>;
}
