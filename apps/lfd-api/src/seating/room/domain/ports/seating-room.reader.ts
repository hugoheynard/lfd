import type { SeatingRef } from "../../../channels/subjects/index.js";
import type { RoomSnapshot, SeatingRoom } from "../entities/seating-room.js";

export abstract class SeatingRoomReader {
  /** Les salles d'un lieu, archivées comprises, celles en service d'abord. */
  abstract inPlace(place: SeatingRef): Promise<readonly RoomSnapshot[]>;

  /** `null` : inconnue. Le lieu de la salle passe ensuite le mur, chez l'appelant. */
  abstract one(id: string): Promise<SeatingRoom | null>;
}
