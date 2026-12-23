import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import type { SeatingRef } from "../../channels/subjects/index.js";
import { subjectKey } from "../../plan/infrastructure/plan-rows.js";
import { allergiesColumns, celebrationColumns } from "../../service/infrastructure/service-rows.js";
import { CarriedServiceData, type CarriedData } from "../domain/ports/carried-service-data.js";

@Injectable()
export class PrismaCarriedServiceData extends CarriedServiceData {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async move(from: SeatingRef, { answers, celebrations }: CarriedData): Promise<void> {
    await this.prisma.seatingGuestAllergies.createMany({
      data: answers.map((answer) => {
        const { subject, guestRef } = answer.toPersistence();
        return { ...subjectKey(subject), guestRef, ...allergiesColumns(answer) };
      }),
    });
    await this.prisma.seatingBookingCelebration.createMany({
      data: celebrations.map((celebration) => {
        const { subject, bookingRef } = celebration.toPersistence();
        return { ...subjectKey(subject), bookingRef, ...celebrationColumns(celebration) };
      }),
    });
    const where = subjectKey(from);
    await this.prisma.seatingGuestAllergies.deleteMany({ where });
    await this.prisma.seatingBookingCelebration.deleteMany({ where });
  }
}
