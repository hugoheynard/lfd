import { Injectable } from "@nestjs/common";

import { UnitOfWork } from "../../../platform/database/unit-of-work.js";
import type { WriteTicket } from "../../../platform/journal/scoped-journal.js";
import type { SeatingRef } from "../../channels/subjects/index.js";
import {
  SEATING_FACTS,
  SeatingJournal,
  type SeatingJournalEntry,
} from "../../journal/seating-journal.js";
import { planEntry, type PlanTarget } from "../../plan/application/plan-desk.js";
import type { SeatingPlan } from "../../plan/domain/entities/seating-plan.js";
import { SeatingPlanNotOpenError } from "../../plan/domain/errors/plan-errors.js";
import { SeatingPlanRepository } from "../../plan/domain/ports/seating-plan.repository.js";
import { SeatingWalls } from "../../shared/application/seating-walls.js";
import type { BookingCelebration } from "../domain/entities/booking-celebration.js";
import type { GuestAllergies } from "../domain/entities/guest-allergies.js";
import { BookingCelebrationRepository } from "../domain/ports/booking-celebration.repository.js";
import { GuestAllergiesRepository } from "../domain/ports/guest-allergies.repository.js";

/** Ce qu'il faut garder, d'après le plan du moment ; `null` : plus rien. */
export type Kept<T> = (plan: SeatingPlan) => T | null | Promise<T | null>;

/** Une donnée du service, son dépôt et ses deux faits. */
interface Shelf<T> {
  readonly load: (subject: SeatingRef, ref: string) => Promise<T | null>;
  readonly save: (kept: T, ticket: WriteTicket) => Promise<void>;
  readonly erase: (gone: T, ticket: WriteTicket) => Promise<void>;
  readonly recorded: SeatingJournalEntry["type"];
  readonly erased: SeatingJournalEntry["type"];
}

/**
 * Ce que les gestes sur les allergies et les célébrations partagent : le mur, le
 * plan verrouillé avec ses convives du moment, puis l'écriture et sa trace,
 * ensemble. Rien n'a changé : rien ne s'écrit ni ne s'inscrit.
 *
 * 🔴 Le fait porte sur le PLAN et ne cite ni convive ni réservation : dire de qui
 * on a enregistré les allergies, c'est déjà parler de sa santé.
 */
@Injectable()
export class ServiceDesk {
  private readonly allergies: Shelf<GuestAllergies>;
  private readonly celebrations: Shelf<BookingCelebration>;

  constructor(
    private readonly walls: SeatingWalls,
    private readonly plans: SeatingPlanRepository,
    private readonly journal: SeatingJournal,
    private readonly uow: UnitOfWork,
    answers: GuestAllergiesRepository,
    celebrations: BookingCelebrationRepository,
  ) {
    this.allergies = {
      load: (subject, ref) => answers.load(subject, ref),
      save: (kept, ticket) => answers.save(kept, ticket),
      erase: (gone, ticket) => answers.erase(gone, ticket),
      recorded: SEATING_FACTS.allergiesRecorded,
      erased: SEATING_FACTS.allergiesErased,
    };
    this.celebrations = {
      load: (subject, ref) => celebrations.load(subject, ref),
      save: (kept, ticket) => celebrations.save(kept, ticket),
      erase: (gone, ticket) => celebrations.erase(gone, ticket),
      recorded: SEATING_FACTS.celebrationRecorded,
      erased: SEATING_FACTS.celebrationErased,
    };
  }

  /**
   * @throws {SeatingSubjectNotFoundError}
   * @throws {SeatingPlanNotOpenError}
   */
  keepAllergies(target: PlanTarget, guestRef: string, kept: Kept<GuestAllergies>): Promise<void> {
    return this.keep(this.allergies, target, guestRef, kept);
  }

  /**
   * @throws {SeatingSubjectNotFoundError}
   * @throws {SeatingPlanNotOpenError}
   */
  keepCelebration(
    target: PlanTarget,
    bookingRef: string,
    kept: Kept<BookingCelebration>,
  ): Promise<void> {
    return this.keep(this.celebrations, target, bookingRef, kept);
  }

  private async keep<T extends { repeats(other: T): boolean }>(
    shelf: Shelf<T>,
    { subject: ref, staffUserId }: PlanTarget,
    dataRef: string,
    kept: Kept<T>,
  ): Promise<void> {
    const { application } = await this.walls.subject(ref, staffUserId);
    await this.uow.run(async () => {
      const plan = await this.plans.load(ref, () => application.liveBookings(ref.id));
      if (plan === null) {
        throw new SeatingPlanNotOpenError();
      }
      const next = await kept(plan);
      const current = await shelf.load(ref, dataRef);
      if (next !== null && current?.repeats(next) !== true) {
        await shelf.save(next, await this.trace(ref, shelf.recorded));
      }
      if (next === null && current !== null) {
        await shelf.erase(current, await this.trace(ref, shelf.erased));
      }
    });
  }

  private trace(ref: SeatingRef, type: SeatingJournalEntry["type"]): Promise<WriteTicket> {
    return this.journal.trace(planEntry(ref, { type, details: {} }));
  }
}
