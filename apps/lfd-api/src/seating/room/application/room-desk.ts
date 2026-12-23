import { Injectable } from "@nestjs/common";
import type { JournalFactType } from "@lfd/backoffice-contracts/journal-facts";

import { UnitOfWork } from "../../../platform/database/unit-of-work.js";
import { SeatingJournal, type SeatingJournalEntry } from "../../journal/seating-journal.js";
import { SeatingWalls } from "../../shared/application/seating-walls.js";
import { seatCount } from "../../shared/domain/table-layout.js";
import type { SeatingRoom } from "../domain/entities/seating-room.js";
import { SeatingRoomNotFoundError } from "../domain/errors/room-errors.js";
import { SeatingRoomRepository } from "../domain/ports/seating-room.repository.js";

/** Le fait d'un geste sur une salle : son lieu et ce qu'elle contient, jamais son nom. */
export function roomFact(room: SeatingRoom, type: JournalFactType): SeatingJournalEntry {
  const { tables } = room.drawing;
  return {
    type,
    subjectType: "seating_room",
    subjectId: room.id,
    payload: {
      placeType: room.place.type,
      placeId: room.place.id,
      tableCount: tables.length,
      seatCount: seatCount(tables),
    },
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
   * @param work rend `false` si rien n'a changé : rien ne s'écrit, rien ne s'inscrit.
   * @throws {SeatingRoomNotFoundError} inconnue, ou d'un lieu hors du mur.
   */
  async change(
    target: { readonly id: string; readonly staffUserId: string },
    type: JournalFactType,
    work: (room: SeatingRoom) => boolean,
  ): Promise<void> {
    await this.uow.run(async () => {
      const room = await this.rooms.load(target.id);
      if (room === null || !(await this.walls.managesPlace(room.place, target.staffUserId))) {
        throw new SeatingRoomNotFoundError();
      }
      if (work(room)) {
        await this.rooms.save(room, await this.journal.trace(roomFact(room, type)));
      }
    });
  }
}
