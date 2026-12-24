import type { JournalFactType } from "@lfd/backoffice-contracts/journal-facts";
import { Injectable } from "@nestjs/common";

import { UnitOfWork } from "../../../platform/database/unit-of-work.js";
import type { SeatingRef } from "../../channels/subjects/index.js";
import { SeatingJournal, type SeatingJournalEntry } from "../../journal/seating-journal.js";
import { SeatingRoomRepository } from "../../room/domain/ports/seating-room.repository.js";
import { SeatingWalls } from "../../shared/application/seating-walls.js";
import { seatCount } from "../../shared/domain/table-layout.js";
import type { HostRoom, SeatingSetup } from "../domain/entities/seating-setup.js";
import { SeatingSetupNotFoundError } from "../domain/errors/setup-errors.js";
import { SeatingSetupReader } from "../domain/ports/seating-setup.reader.js";
import { SeatingSetupRepository } from "../domain/ports/seating-setup.repository.js";

/** Le fait d'un geste sur une mise en place : son lieu, son espace, ses tables, jamais son nom. */
export function setupFact(
  setup: SeatingSetup,
  place: SeatingRef,
  type: JournalFactType,
): SeatingJournalEntry {
  const { id, roomId, tables } = setup.toPersistence();
  return {
    type,
    subjectType: "seating_setup",
    subjectId: id,
    payload: {
      placeType: place.type,
      placeId: place.id,
      roomId,
      tableCount: tables.length,
      seatCount: seatCount(tables),
    },
  };
}

/** Ce que les gestes sur une mise en place existante partagent : le mur, les verrous, la trace. */
@Injectable()
export class SetupDesk {
  constructor(
    private readonly walls: SeatingWalls,
    private readonly rooms: SeatingRoomRepository,
    private readonly setups: SeatingSetupRepository,
    private readonly reader: SeatingSetupReader,
    private readonly journal: SeatingJournal,
    private readonly uow: UnitOfWork,
  ) {}

  /**
   * Verrouille l'espace, PUIS la mise en place : corriger l'espace attend, et
   * deux gestes ne s'attendent jamais l'un l'autre.
   *
   * @param work rend `false` si rien n'a changé : rien ne s'écrit, rien ne s'inscrit.
   * @throws {SeatingSetupNotFoundError} inconnue, ou d'un lieu hors du mur.
   */
  async change(
    { id, staffUserId }: { readonly id: string; readonly staffUserId: string },
    type: JournalFactType,
    work: (setup: SeatingSetup, host: HostRoom) => boolean,
  ): Promise<void> {
    await this.uow.run(async () => {
      const seen = await this.reader.one(id);
      const room = seen === null ? null : await this.rooms.load(seen.roomId);
      if (room === null || !(await this.walls.managesPlace(room.place, staffUserId))) {
        throw new SeatingSetupNotFoundError();
      }
      const setup = await this.setups.load(id);
      if (setup === null) {
        throw new SeatingSetupNotFoundError();
      }
      if (work(setup, { room, inService: await this.reader.inServiceOf([room.id]) })) {
        const ticket = await this.journal.trace(setupFact(setup, room.place, type));
        await this.setups.save(setup, ticket);
      }
    });
  }
}
