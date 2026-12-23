import { Injectable } from "@nestjs/common";

import { AllergenCatalogueReader } from "../../../allergens/channels/choices/allergen-catalogue.reader.js";
import { Clock } from "../../../platform/time/clock.js";
import {
  SeatingTableReader,
  type BookingTable,
  type GuestAllergyOptions,
  type GuestCelebration,
  type GuestTable,
  type OnlineWindow,
  type SeatingVisit,
} from "../../channels/guests/index.js";
import type { SeatingRef } from "../../channels/subjects/index.js";
import { BookingCodeRepository } from "../../joining/domain/ports/booking-code.repository.js";
import { PartyRequestReader } from "../../joining/domain/ports/party-request.reader.js";
import { partySizeOf, requestStateOf } from "../../joining/domain/services/join-parties.js";
import type { RosterBooking, RosterGuest } from "../../plan/domain/entities/guest-roster.js";
import type { SeatingPlan } from "../../plan/domain/entities/seating-plan.js";
import { SeatingPlanReader } from "../../plan/domain/ports/seating-plan.reader.js";
import { SeatingPlanSnapshots } from "../../plan/domain/ports/seating-plan-snapshots.js";
import { proposedMenu } from "../../service/application/proposed-menu.js";
import { CONSENT_TEXT, CONSENT_VERSION } from "../../service/domain/consent.js";
import { BookingCelebrationRepository } from "../../service/domain/ports/booking-celebration.repository.js";
import { SeatingWalls } from "../../shared/application/seating-walls.js";
import { onlineWindow } from "../domain/online-window.js";
import { AnswerDatesReader } from "../domain/ports/answer-dates.reader.js";
import { PublicAnswersPolicy } from "../domain/public-answers.js";
import { bookingIn } from "./guest-plans.js";

/** Ce qu'un client lit du plan. Sans verrou, et rien ne s'écrit. */
@Injectable()
export class PlannedTableReader extends SeatingTableReader {
  constructor(
    private readonly walls: SeatingWalls,
    private readonly plans: SeatingPlanReader,
    private readonly snapshots: SeatingPlanSnapshots,
    private readonly codes: BookingCodeRepository,
    private readonly requests: PartyRequestReader,
    private readonly celebrations: BookingCelebrationRepository,
    private readonly answers: AnswerDatesReader,
    private readonly allergens: AllergenCatalogueReader,
    private readonly policy: PublicAnswersPolicy,
    private readonly clock: Clock,
  ) {
    super();
  }

  async ofBooking(visit: SeatingVisit, bookingRef: string): Promise<BookingTable | null> {
    const { subject } = visit;
    const plan = await this.planOf(subject);
    const booking = plan === null ? null : bookingIn(plan, bookingRef);
    if (plan === null || booking === null) {
      return null;
    }
    const dates = await this.answerDatesOf(subject, booking.guests);
    const { servesMeal } = plan.toPersistence();
    return {
      ...this.windowIn(plan, visit),
      servesMeal,
      answersOpen: servesMeal && this.policy.open,
      code: (await this.codes.load(subject, bookingRef))?.code ?? null,
      partySize: partySizeOf(plan, bookingRef),
      request: requestStateOf(plan, await this.requests.latestOf(subject, bookingRef)),
      guests: booking.guests.map(({ ref, name }) => ({ ref, name, answered: dates.has(ref) })),
      celebration: await this.celebrationOf(subject, booking),
    };
  }

  async ofGuest(visit: SeatingVisit, guestRef: string): Promise<GuestTable | null> {
    const plan = await this.planOf(visit.subject);
    if (plan === null) {
      return null;
    }
    const guest = plan.roster.hasGuest(guestRef) ? plan.roster.guest(guestRef) : null;
    const dates = await this.answerDatesOf(visit.subject, guest === null ? [] : [guest]);
    const asked = guest !== null && plan.toPersistence().servesMeal && this.policy.open;
    return {
      ...this.windowIn(plan, visit),
      answeredAt: dates.get(guestRef) ?? null,
      allergyOptions: asked ? await this.options() : null,
    };
  }

  async windowOf({ subject, startsAt }: SeatingVisit): Promise<OnlineWindow | null> {
    const hours = await this.snapshots.guestDeadlineHours(subject);
    return hours === null ? null : onlineWindow(startsAt, hours, this.clock.now());
  }

  private planOf(subject: SeatingRef): Promise<SeatingPlan | null> {
    const application = this.walls.forGuests(subject);
    return this.plans.find(subject, () => application.liveBookings(subject.id));
  }

  private windowIn(plan: SeatingPlan, { startsAt }: SeatingVisit): OnlineWindow {
    return onlineWindow(startsAt, plan.toPersistence().guestDeadlineHours, this.clock.now());
  }

  /** La réponse d'une personne partie n'est pas celle de la nouvelle : elle n'a pas répondu. */
  private async answerDatesOf(
    subject: SeatingRef,
    guests: readonly RosterGuest[],
  ): Promise<ReadonlyMap<string, Date>> {
    const persons = new Map(guests.map(({ ref, personRev }) => [ref, personRev]));
    const dates = persons.size === 0 ? [] : await this.answers.of(subject, [...persons.keys()]);
    return new Map(
      dates
        .filter(({ guestRef, personRev }) => persons.get(guestRef) === personRev)
        .map(({ guestRef, answeredAt }) => [guestRef, answeredAt]),
    );
  }

  private async celebrationOf(
    subject: SeatingRef,
    booking: RosterBooking,
  ): Promise<GuestCelebration | null> {
    const found = await this.celebrations.load(subject, booking.ref);
    if (found === null) {
      return null;
    }
    const { kind, note, surprise } = found.toPersistence();
    return { kind, note, guestRef: found.celebratedIn(booking), surprise };
  }

  private async options(): Promise<GuestAllergyOptions> {
    const { categories } = proposedMenu(await this.allergens.catalogue());
    return { categories, consentText: CONSENT_TEXT, consentVersion: CONSENT_VERSION };
  }
}
