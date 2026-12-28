import type { WriteTicket } from "../../../../platform/journal/scoped-journal.js";
import type { SeatingSetup } from "../entities/seating-setup.js";

/**
 * Le port d'écriture. 🔴 L'appelant verrouille l'ESPACE d'abord : cet ordre évite
 * l'interblocage, et fige le sol et les noms que la mise en place doit respecter.
 */
export abstract class SeatingSetupRepository {
  /** La mise en place, sa ligne verrouillée jusqu'à la fin du geste. */
  abstract load(id: string): Promise<SeatingSetup | null>;

  abstract save(setup: SeatingSetup, ticket: WriteTicket): Promise<void>;
}
