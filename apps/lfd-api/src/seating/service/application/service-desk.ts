import { Injectable } from "@nestjs/common";

import type { PlanTarget } from "../../plan/application/plan-desk.js";
import { SeatingWalls } from "../../shared/application/seating-walls.js";
import type { BookingCelebration } from "../domain/entities/booking-celebration.js";
import type { GuestAllergies } from "../domain/entities/guest-allergies.js";
import { ServiceShelves, type Kept } from "./service-shelves.js";

/** Les gestes de l'ÉQUIPE sur les allergies et les célébrations : son mur, puis l'écriture. */
@Injectable()
export class ServiceDesk {
  constructor(
    private readonly walls: SeatingWalls,
    private readonly shelves: ServiceShelves,
  ) {}

  /**
   * @throws {SeatingSubjectNotFoundError}
   * @throws {SeatingPlanNotOpenError}
   */
  async keepAllergies(
    { subject, staffUserId }: PlanTarget,
    guestRef: string,
    kept: Kept<GuestAllergies>,
  ): Promise<void> {
    const granted = await this.walls.subject(subject, staffUserId);
    await this.shelves.keepAllergies(granted, guestRef, kept);
  }

  /**
   * @throws {SeatingSubjectNotFoundError}
   * @throws {SeatingPlanNotOpenError}
   */
  async keepCelebration(
    { subject, staffUserId }: PlanTarget,
    bookingRef: string,
    kept: Kept<BookingCelebration>,
  ): Promise<void> {
    const granted = await this.walls.subject(subject, staffUserId);
    await this.shelves.keepCelebration(granted, bookingRef, kept);
  }
}
