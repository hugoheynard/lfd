import { Injectable } from "@nestjs/common";

import {
  SeatingCelebrations,
  type GuestCelebration,
  type SeatingVisit,
} from "../../channels/guests/index.js";
import type { SeatingPlan } from "../../plan/domain/entities/seating-plan.js";
import { ServiceShelves } from "../../service/application/service-shelves.js";
import { BookingCelebration } from "../../service/domain/entities/booking-celebration.js";
import { SeatingWalls } from "../../shared/application/seating-walls.js";
import { GuestPlans, withoutPlanWords } from "./guest-plans.js";

/** Ce qu'un acheteur dit fêter, pour sa réservation. */
@Injectable()
export class OwnCelebrations extends SeatingCelebrations {
  constructor(
    private readonly walls: SeatingWalls,
    private readonly shelves: ServiceShelves,
    private readonly guests: GuestPlans,
  ) {
    super();
  }

  record(visit: SeatingVisit, bookingRef: string, celebration: GuestCelebration): Promise<void> {
    return this.keep(visit, bookingRef, (plan) =>
      BookingCelebration.record(
        visit.subject,
        { ref: bookingRef, guests: plan.roster.guestsOf([bookingRef]) },
        celebration,
      ),
    );
  }

  erase(visit: SeatingVisit, bookingRef: string): Promise<void> {
    return this.keep(visit, bookingRef, () => null);
  }

  private keep(
    visit: SeatingVisit,
    bookingRef: string,
    kept: (plan: SeatingPlan) => BookingCelebration | null,
  ): Promise<void> {
    const { subject: ref } = visit;
    return withoutPlanWords(
      this.shelves.keepCelebration(
        { ref, application: this.walls.forGuests(ref) },
        bookingRef,
        (plan) => {
          this.guests.assertBookingMayChange(plan, visit, bookingRef);
          return kept(plan);
        },
      ),
    );
  }
}
