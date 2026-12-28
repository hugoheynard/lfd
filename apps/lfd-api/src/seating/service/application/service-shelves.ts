import { Injectable } from "@nestjs/common";

import { UnitOfWork } from "../../../platform/database/unit-of-work.js";
import type { WriteTicket } from "../../../platform/journal/scoped-journal.js";
import type { SeatingApplication, SeatingRef } from "../../channels/subjects/index.js";
import {
  SEATING_FACTS,
  SeatingJournal,
  type SeatingJournalEntry,
} from "../../journal/seating-journal.js";
import { planEntry } from "../../plan/application/plan-desk.js";
import type { SeatingPlan } from "../../plan/domain/entities/seating-plan.js";
import { SeatingPlanNotOpenError } from "../../plan/domain/errors/plan-errors.js";
import { SeatingPlanRepository } from "../../plan/domain/ports/seating-plan.repository.js";
import type { BookingCelebration } from "../domain/entities/booking-celebration.js";
import type { GuestAllergies } from "../domain/entities/guest-allergies.js";
import { BookingCelebrationRepository } from "../domain/ports/booking-celebration.repository.js";
import { GuestAllergiesRepository } from "../domain/ports/guest-allergies.repository.js";

/** Ce qu'il faut garder, d'après le plan du moment ; `null` : plus rien. */
export type Kept<T> = (plan: SeatingPlan) => T | null | Promise<T | null>;

/** Un sujet dont l'accès est déjà accordé, et l'application qui en répond. */
export interface AdmittedSubject {
  readonly ref: SeatingRef;
  readonly application: SeatingApplication;
}

/** Une donnée du service, son dépôt et ses deux faits. */
interface Shelf<T> {
  readonly load: (subject: SeatingRef, ref: string) => Promise<T | null>;
  readonly save: (kept: T, ticket: WriteTicket) => Promise<void>;
  readonly erase: (gone: T, ticket: WriteTicket) => Promise<void>;
  readonly recorded: SeatingJournalEntry["type"];
  readonly erased: SeatingJournalEntry["type"];
}

/**
 * Écrire une allergie ou une célébration, une fois l'accès accordé : le plan
 * verrouillé avec ses convives du moment, puis l'écriture et sa trace, ensemble.
 * Rien n'a changé : rien ne s'écrit ni ne s'inscrit.
 *
 * 🔴 Le fait porte sur le PLAN et ne cite ni convive ni réservation : dire de qui
 * on a enregistré les allergies, c'est déjà parler de sa santé.
 */
@Injectable()
export class ServiceShelves {
  private readonly allergies: Shelf<GuestAllergies>;
  private readonly celebrations: Shelf<BookingCelebration>;

  constructor(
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

  /** @throws {SeatingPlanNotOpenError} */
  keepAllergies(
    subject: AdmittedSubject,
    guestRef: string,
    kept: Kept<GuestAllergies>,
  ): Promise<void> {
    return this.keep(this.allergies, subject, guestRef, kept);
  }

  /** @throws {SeatingPlanNotOpenError} */
  keepCelebration(
    subject: AdmittedSubject,
    bookingRef: string,
    kept: Kept<BookingCelebration>,
  ): Promise<void> {
    return this.keep(this.celebrations, subject, bookingRef, kept);
  }

  /** Efface sans rien demander au plan : ni son absence ni un billet mort ne retient une donnée de santé. */
  async eraseAllergies(ref: SeatingRef, guestRef: string): Promise<void> {
    await this.uow.run(async () => {
      const current = await this.allergies.load(ref, guestRef);
      if (current !== null) {
        await this.allergies.erase(current, await this.trace(ref, this.allergies.erased));
      }
    });
  }

  private async keep<T extends { repeats(other: T): boolean }>(
    shelf: Shelf<T>,
    { ref, application }: AdmittedSubject,
    dataRef: string,
    kept: Kept<T>,
  ): Promise<void> {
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
