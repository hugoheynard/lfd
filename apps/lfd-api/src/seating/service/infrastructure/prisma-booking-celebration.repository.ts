import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import type { SeatingRef } from "../../channels/subjects/index.js";
import { subjectKey } from "../../plan/infrastructure/plan-rows.js";
import type { BookingCelebration } from "../domain/entities/booking-celebration.js";
import { BookingCelebrationRepository } from "../domain/ports/booking-celebration.repository.js";
import { celebrationColumns, toCelebration } from "./service-rows.js";

@Injectable()
export class PrismaBookingCelebrationRepository extends BookingCelebrationRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async load(subject: SeatingRef, bookingRef: string): Promise<BookingCelebration | null> {
    const row = await this.prisma.seatingBookingCelebration.findUnique({
      where: { subjectType_subjectId_bookingRef: { ...subjectKey(subject), bookingRef } },
    });
    return row === null ? null : toCelebration(row);
  }

  async save(celebration: BookingCelebration): Promise<void> {
    const key = keyOf(celebration);
    const columns = celebrationColumns(celebration);
    await this.prisma.seatingBookingCelebration.upsert({
      where: { subjectType_subjectId_bookingRef: key },
      create: { ...key, ...columns },
      update: columns,
    });
  }

  async erase(celebration: BookingCelebration): Promise<void> {
    await this.prisma.seatingBookingCelebration.deleteMany({ where: keyOf(celebration) });
  }
}

function keyOf(celebration: BookingCelebration) {
  const { subject, bookingRef } = celebration.toPersistence();
  return { ...subjectKey(subject), bookingRef };
}
