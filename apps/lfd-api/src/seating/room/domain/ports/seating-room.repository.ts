import type { WriteTicket } from "../../../../platform/journal/scoped-journal.js";
import type { SeatingRoom } from "../entities/seating-room.js";

/** Le port d'écriture. Le lieu de la salle lue passe ensuite le mur, chez l'appelant. */
export abstract class SeatingRoomRepository {
  /** La salle, sa ligne verrouillée jusqu'à la fin du geste. */
  abstract load(id: string): Promise<SeatingRoom | null>;

  abstract save(room: SeatingRoom, ticket: WriteTicket): Promise<void>;
}
