import { Injectable } from "@nestjs/common";

import { Clock } from "../../../platform/time/clock.js";
import type { SeatingVisit } from "../../channels/guests/index.js";
import type { RosterBooking } from "../../plan/domain/entities/guest-roster.js";
import type { SeatingPlan } from "../../plan/domain/entities/seating-plan.js";
import { SeatingPlanNotOpenError } from "../../plan/domain/errors/plan-errors.js";
import { NoTableForBookingError } from "../domain/errors/guest-errors.js";
import { assertStillOpen, onlineWindow } from "../domain/online-window.js";

/** Ce que partagent les gestes d'un client : sa réservation est à table, et il est encore temps. */
@Injectable()
export class GuestPlans {
  constructor(private readonly clock: Clock) {}

  /**
   * @throws {NoTableForBookingError}
   * @throws {OnlineChangesClosedError}
   */
  assertBookingMayChange(plan: SeatingPlan, visit: SeatingVisit, bookingRef: string): void {
    if (!plan.roster.hasBooking(bookingRef)) {
      throw new NoTableForBookingError();
    }
    this.assertInTime(plan, visit);
  }

  /** @throws {OnlineChangesClosedError} */
  assertInTime(plan: SeatingPlan, { startsAt }: SeatingVisit): void {
    const { guestDeadlineHours } = plan.toPersistence();
    assertStillOpen(onlineWindow(startsAt, guestDeadlineHours, this.clock.now()));
  }
}

/** Un client ne lit pas « ouvrez le plan » : sans plan, il n'a pas de table. */
export async function withoutPlanWords<T>(gesture: Promise<T>): Promise<T> {
  try {
    return await gesture;
  } catch (error: unknown) {
    throw error instanceof SeatingPlanNotOpenError ? new NoTableForBookingError() : error;
  }
}

export function bookingIn(plan: SeatingPlan, bookingRef: string): RosterBooking | null {
  return plan.roster.bookings.find(({ ref }) => ref === bookingRef) ?? null;
}
