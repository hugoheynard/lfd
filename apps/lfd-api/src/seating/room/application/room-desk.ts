import { Injectable } from "@nestjs/common";
import type { JournalFactType } from "@lfd/backoffice-contracts/journal-facts";

import { UnitOfWork } from "../../../platform/database/unit-of-work.js";
import { SeatingJournal, type SeatingJournalEntry } from "../../journal/seating-journal.js";
import { SeatingWalls } from "../../shared/application/seating-walls.js";
import type { SeatingRoom } from "../domain/entities/seating-room.js";
import { SeatingRoomNotFoundError } from "../domain/errors/room-errors.js";
import { SeatingRoomRepository } from "../domain/ports/seating-room.repository.js";

/** Le fait d'un geste sur une salle : son lieu, jamais son nom. */
export function roomFact(room: SeatingRoom, type: JournalFactType): SeatingJournalEntry {
  return {
    type,
    subjectType: "seating_room",
    subjectId: room.id,
    payload: { placeType: room.place.type, placeId: room.place.id },
  };
}

/** Ce que les gestes sur une salle existante partagent : le mur de SON lieu, le verrou, la trace. */
@Injectable()
export class RoomDesk {
  constructor(
    private readonly walls: SeatingWalls,
    private readonly rooms: SeatingRoomRepository,
    private readonly journal: SeatingJournal,
    private readonly uow: UnitOfWork,
  ) {}

  /**
   * @param work appelé l'espace verrouillé ; rend `false` si rien n'a changé : rien ne s'écrit, rien ne s'inscrit.
   * @throws {SeatingRoomNotFoundError} inconnue, ou d'un lieu hors du mur.
   */
  async change(
    target: { readonly id: string; readonly staffUserId: string },
    type: JournalFactType,
    work: (room: SeatingRoom) => boolean | Promise<boolean>,
  ): Promise<void> {
    await this.uow.run(async () => {
      const room = await this.rooms.load(target.id);
      if (room === null || !(await this.walls.managesPlace(room.place, target.staffUserId))) {
        throw new SeatingRoomNotFoundError();
      }
      if (await work(room)) {
        await this.rooms.save(room, await this.journal.trace(roomFact(room, type)));
      }
    });
  }
}
