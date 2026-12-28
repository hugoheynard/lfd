import type { DoorTicketTally } from "../door-flags.js";
import type { DoorScope } from "../door-roster.js";

/** **Les billets d'une séance, comptés pour la porte** (`plan-e3.md`, § 7.1) ; un billet annulé n'est pas attendu. */
export abstract class DoorTicketTallyReader {
  abstract of(scope: DoorScope): Promise<DoorTicketTally>;
}
