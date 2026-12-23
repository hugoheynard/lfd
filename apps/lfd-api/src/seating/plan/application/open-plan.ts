import type { OpenSeatingPlanPayload } from "@lfd/backoffice-contracts";
import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../platform/database/unit-of-work.js";
import { IdGenerator } from "../../../platform/id/id-generator.js";
import { intentSubject } from "../../../platform/intent/intent-subject.js";
import { NOTHING_TO_REPLAY, OncePerIntent } from "../../../platform/intent/once-per-intent.js";
import type { SeatingRef, SeatingSubject } from "../../channels/subjects/index.js";
import { SEATING_FACTS, SeatingJournal } from "../../journal/seating-journal.js";
import { SeatingRoomNotFoundError } from "../../room/domain/errors/room-errors.js";
import { SeatingRoomReader } from "../../room/domain/ports/seating-room.reader.js";
import { SeatingWalls } from "../../shared/application/seating-walls.js";
import { seatCount, type Floor, type TableLayout } from "../../shared/domain/table-layout.js";
import { SeatingPlan } from "../domain/entities/seating-plan.js";
import { SeatingPlanRepository } from "../domain/ports/seating-plan.repository.js";
import { planEntry } from "./plan-desk.js";

export class OpenSeatingPlanCommand {
  constructor(
    readonly subject: SeatingRef,
    readonly opening: OpenSeatingPlanPayload,
    readonly staffUserId: string,
    readonly intentKey: string,
  ) {}
}

/**
 * Ouvre le plan d'un sujet, sur la copie d'une salle de SON lieu ou sur une
 * salle vide. Le double clic réussit deux fois ; une autre personne, elle, lit
 * que le plan est déjà ouvert.
 */
@CommandHandler(OpenSeatingPlanCommand)
export class OpenSeatingPlanHandler implements ICommandHandler<OpenSeatingPlanCommand, void> {
  constructor(
    private readonly walls: SeatingWalls,
    private readonly rooms: SeatingRoomReader,
    private readonly plans: SeatingPlanRepository,
    private readonly journal: SeatingJournal,
    private readonly uow: UnitOfWork,
    private readonly ids: IdGenerator,
    private readonly intents: OncePerIntent,
  ) {}

  execute(command: OpenSeatingPlanCommand): Promise<void> {
    const { subject, opening, staffUserId, intentKey } = command;
    return this.intents.runSealed(
      {
        actorId: staffUserId,
        key: intentKey,
        gesture: "seating.plan.open",
        subject: intentSubject("seating-plan", subject, opening),
      },
      NOTHING_TO_REPLAY,
      (seal) => this.open(command, seal),
    );
  }

  private async open(
    { subject: ref, opening, staffUserId }: OpenSeatingPlanCommand,
    seal: () => Promise<void>,
  ): Promise<void> {
    const { subject } = await this.walls.subject(ref, staffUserId);
    const { widthCm, lengthCm, tables } = await this.floorOf(opening, subject);
    const plan = SeatingPlan.open(
      {
        subject: ref,
        widthCm,
        lengthCm,
        tables: tables.map((table) => ({ ...table, id: this.ids.next() })),
        seatedCategoryIds: opening.seatedCategoryIds,
      },
      subject.categories.map(({ id }) => id),
    );
    await this.uow.run(async () => {
      const ticket = await this.journal.trace(
        planEntry(ref, {
          type: SEATING_FACTS.planOpened,
          details: {
            roomId: opening.roomId,
            tableCount: tables.length,
            seatCount: seatCount(tables),
          },
        }),
      );
      await this.plans.open(plan, ticket);
      await seal();
    });
  }

  /** @throws {SeatingRoomNotFoundError} inconnue, ou d'un autre lieu que celui de la soirée. */
  private async floorOf(
    { roomId, widthCm, lengthCm }: OpenSeatingPlanPayload,
    { place }: SeatingSubject,
  ): Promise<Floor & { readonly tables: readonly TableLayout[] }> {
    if (roomId === null) {
      return { widthCm, lengthCm, tables: [] };
    }
    const room = await this.rooms.one(roomId);
    if (room === null || room.place.type !== place?.type || room.place.id !== place.id) {
      throw new SeatingRoomNotFoundError();
    }
    return room.drawingToCopy();
  }
}
