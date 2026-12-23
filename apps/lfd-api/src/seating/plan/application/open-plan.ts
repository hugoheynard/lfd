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
import { SeatingWalls, type GrantedSubject } from "../../shared/application/seating-walls.js";
import type { DecoratedFloor } from "../../shared/domain/doors.js";
import { seatCount, type TableLayout } from "../../shared/domain/table-layout.js";
import { SeatingPlan } from "../domain/entities/seating-plan.js";
import { RescheduledPlanToCarryError } from "../domain/errors/plan-errors.js";
import { SeatingPlanSnapshots } from "../domain/ports/seating-plan-snapshots.js";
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
 * que le plan est déjà ouvert. Une soirée reportée reprend son plan, elle n'en
 * ouvre pas un neuf (`CarrySeatingPlanCommand`).
 */
@CommandHandler(OpenSeatingPlanCommand)
export class OpenSeatingPlanHandler implements ICommandHandler<OpenSeatingPlanCommand, void> {
  constructor(
    private readonly walls: SeatingWalls,
    private readonly rooms: SeatingRoomReader,
    private readonly plans: SeatingPlanRepository,
    private readonly snapshots: SeatingPlanSnapshots,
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
    const granted = await this.walls.subject(ref, staffUserId);
    await this.assertNothingToCarry(granted);
    const { subject } = granted;
    const { widthCm, lengthCm, doors, partitions, blocks, tables } = await this.floorOf(
      opening,
      subject,
    );
    const plan = SeatingPlan.open(
      {
        subject: ref,
        widthCm,
        lengthCm,
        doors,
        partitions,
        blocks,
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

  /** @throws {RescheduledPlanToCarryError} la soirée est un report, et l'ancienne avait un plan. */
  private async assertNothingToCarry({ ref, application }: GrantedSubject): Promise<void> {
    const rescheduled = (await application.sourcesFor(ref.id)).filter(
      ({ replacements }) => replacements !== null,
    );
    const plans = await this.snapshots.tableCounts(
      ref.type,
      rescheduled.map(({ id }) => id),
    );
    if (plans.size > 0) {
      throw new RescheduledPlanToCarryError();
    }
  }

  /** @throws {SeatingRoomNotFoundError} inconnue, ou d'un autre lieu que celui de la soirée. */
  private async floorOf(
    { roomId, widthCm, lengthCm }: OpenSeatingPlanPayload,
    { place }: SeatingSubject,
  ): Promise<DecoratedFloor & { readonly tables: readonly TableLayout[] }> {
    if (roomId === null) {
      return { widthCm, lengthCm, doors: [], partitions: [], blocks: [], tables: [] };
    }
    const room = await this.rooms.one(roomId);
    if (room === null || room.place.type !== place?.type || room.place.id !== place.id) {
      throw new SeatingRoomNotFoundError();
    }
    return room.drawingToCopy();
  }
}
