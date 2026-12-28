import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../platform/database/unit-of-work.js";
import { IdGenerator } from "../../../platform/id/id-generator.js";
import { intentSubject } from "../../../platform/intent/intent-subject.js";
import { NOTHING_TO_REPLAY, OncePerIntent } from "../../../platform/intent/once-per-intent.js";
import type { WriteTicket } from "../../../platform/journal/scoped-journal.js";
import type { SeatingRef, SeatingSource } from "../../channels/subjects/index.js";
import { SEATING_FACTS, SeatingJournal } from "../../journal/seating-journal.js";
import { BookingCodeRepository } from "../../joining/domain/ports/booking-code.repository.js";
import { planEntry, type PlanTarget } from "../../plan/application/plan-desk.js";
import type { SeatingPlan } from "../../plan/domain/entities/seating-plan.js";
import { SeatingPlanRepository } from "../../plan/domain/ports/seating-plan.repository.js";
import { SeatingPlanSnapshots } from "../../plan/domain/ports/seating-plan-snapshots.js";
import { ServiceDataReader } from "../../service/domain/ports/service-data.reader.js";
import { SeatingWalls, type GrantedSubject } from "../../shared/application/seating-walls.js";
import { seatCount } from "../../shared/domain/table-layout.js";
import { carriedPlan } from "../domain/carried-plan.js";
import {
  carriedAnswers,
  carriedCelebrations,
  type RescheduledSubject,
} from "../domain/carried-service.js";
import { PlanToCarryNotFoundError } from "../domain/errors/carry-errors.js";
import { CarriedServiceData } from "../domain/ports/carried-service-data.js";

export class CarrySeatingPlanCommand {
  constructor(
    readonly target: PlanTarget,
    readonly source: SeatingRef,
    readonly intentKey: string,
  ) {}
}

/**
 * Ouvre le plan d'un sujet en reprenant celui d'un autre (`plan-de-table.md`, § 10).
 * D'un report, tout suit : tablées, verrous, codes, places, célébrations et
 * allergies, dans une seule transaction.
 *
 * Le mur vaut pour les DEUX sujets : l'ancien n'est admis que s'il est parmi ceux
 * que l'application propose pour le nouveau, déjà accordé à cette personne.
 */
@CommandHandler(CarrySeatingPlanCommand)
export class CarrySeatingPlanHandler implements ICommandHandler<CarrySeatingPlanCommand, void> {
  constructor(
    private readonly walls: SeatingWalls,
    private readonly plans: SeatingPlanRepository,
    private readonly snapshots: SeatingPlanSnapshots,
    private readonly codes: BookingCodeRepository,
    private readonly service: ServiceDataReader,
    private readonly moved: CarriedServiceData,
    private readonly journal: SeatingJournal,
    private readonly uow: UnitOfWork,
    private readonly ids: IdGenerator,
    private readonly intents: OncePerIntent,
  ) {}

  /**
   * @throws {SeatingSubjectNotFoundError}
   * @throws {PlanToCarryNotFoundError}
   * @throws {SeatingPlanAlreadyOpenError}
   */
  execute({ target, source, intentKey }: CarrySeatingPlanCommand): Promise<void> {
    return this.intents.runSealed(
      {
        actorId: target.staffUserId,
        key: intentKey,
        gesture: "seating.plan.carry",
        subject: intentSubject("seating-plan", target.subject, source),
      },
      NOTHING_TO_REPLAY,
      (seal) => this.carry(target, source, seal),
    );
  }

  private async carry(
    { subject: ref, staffUserId }: PlanTarget,
    from: SeatingRef,
    seal: () => Promise<void>,
  ): Promise<void> {
    const granted = await this.walls.subject(ref, staffUserId);
    const source = await sourceOf(granted, from);
    await this.uow.run(async () => {
      const snapshot = await this.snapshots.one(from);
      if (snapshot === null) {
        throw new PlanToCarryNotFoundError();
      }
      const live = await granted.application.liveBookings(ref.id);
      const { replacements } = source;
      const categoryIds = granted.subject.categories.map(({ id }) => id);
      const plan = carriedPlan(snapshot, { subject: ref, categoryIds, live, replacements }, () =>
        this.ids.next(),
      );
      const ticket = await this.trace(plan);
      await this.plans.open(plan, ticket);
      if (replacements !== null) {
        await this.carryGuests(from, { subject: ref, live, replacements }, ticket);
      }
      await seal();
    });
  }

  private async carryGuests(
    from: SeatingRef,
    to: RescheduledSubject,
    ticket: WriteTicket,
  ): Promise<void> {
    const bookings = new Set(to.live.map(({ ref }) => ref));
    const codes = (await this.codes.allOf(from)).filter(({ bookingRef }) =>
      bookings.has(bookingRef),
    );
    await this.codes.add(
      codes.map((code) => code.carriedTo(to.subject)),
      ticket,
    );
    const answers = carriedAnswers(await this.service.allergiesOf(from), to);
    const celebrations = carriedCelebrations(await this.service.celebrationsOf(from), to);
    await this.moved.move(from, { answers, celebrations }, ticket);
  }

  private trace(plan: SeatingPlan): Promise<WriteTicket> {
    const { subject, tables, parties, assignments } = plan.toPersistence();
    return this.journal.trace(
      planEntry(subject, {
        type: SEATING_FACTS.planCarried,
        details: {
          tableCount: tables.length,
          seatCount: seatCount(tables),
          partyCount: parties.length,
          guestCount: assignments.length,
        },
      }),
    );
  }
}

/** @throws {PlanToCarryNotFoundError} */
async function sourceOf(
  { ref, application }: GrantedSubject,
  from: SeatingRef,
): Promise<SeatingSource> {
  const sources = from.type === ref.type ? await application.sourcesFor(ref.id) : [];
  const source = sources.find(({ id }) => id === from.id);
  if (source === undefined) {
    throw new PlanToCarryNotFoundError();
  }
  return source;
}
