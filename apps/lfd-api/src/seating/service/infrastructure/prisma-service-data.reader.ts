import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import type { SeatingRef } from "../../channels/subjects/index.js";
import { subjectKey } from "../../plan/infrastructure/plan-rows.js";
import type { BookingCelebration } from "../domain/entities/booking-celebration.js";
import type { GuestAllergies } from "../domain/entities/guest-allergies.js";
import { ServiceDataReader } from "../domain/ports/service-data.reader.js";
import { toCelebration, toGuestAllergies } from "./service-rows.js";

@Injectable()
export class PrismaServiceDataReader extends ServiceDataReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async allergiesOf(subject: SeatingRef): Promise<readonly GuestAllergies[]> {
    const rows = await this.prisma.seatingGuestAllergies.findMany({ where: subjectKey(subject) });
    return rows.map(toGuestAllergies);
  }

  async celebrationsOf(subject: SeatingRef): Promise<readonly BookingCelebration[]> {
    const rows = await this.prisma.seatingBookingCelebration.findMany({
      where: subjectKey(subject),
    });
    return rows.map(toCelebration);
  }
}
