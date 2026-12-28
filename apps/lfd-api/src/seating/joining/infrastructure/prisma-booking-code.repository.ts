import { Injectable } from "@nestjs/common";

import type { SeatingBookingCode as CodeRow } from "../../../platform/database/client/client.js";
import { PrismaService } from "../../../platform/database/prisma.service.js";
import type { SeatingRef } from "../../channels/subjects/index.js";
import { subjectKey } from "../../plan/infrastructure/plan-rows.js";
import { BookingCode } from "../domain/entities/booking-code.js";
import { BookingCodeRepository } from "../domain/ports/booking-code.repository.js";

@Injectable()
export class PrismaBookingCodeRepository extends BookingCodeRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async load(subject: SeatingRef, bookingRef: string): Promise<BookingCode | null> {
    const row = await this.prisma.seatingBookingCode.findUnique({
      where: { subjectType_subjectId_bookingRef: { ...subjectKey(subject), bookingRef } },
    });
    return row === null ? null : toBookingCode(row);
  }

  async byCode(subject: SeatingRef, code: string): Promise<BookingCode | null> {
    const row = await this.prisma.seatingBookingCode.findUnique({
      where: { subjectType_subjectId_code: { ...subjectKey(subject), code } },
    });
    return row === null ? null : toBookingCode(row);
  }

  async allOf(subject: SeatingRef): Promise<readonly BookingCode[]> {
    const rows = await this.prisma.seatingBookingCode.findMany({ where: subjectKey(subject) });
    return rows.map(toBookingCode);
  }

  async add(codes: readonly BookingCode[]): Promise<void> {
    await this.prisma.seatingBookingCode.createMany({
      data: codes.map(({ subject, bookingRef, code }) => ({
        ...subjectKey(subject),
        bookingRef,
        code,
      })),
    });
  }
}

function toBookingCode({ subjectType, subjectId, bookingRef, code }: CodeRow): BookingCode {
  return BookingCode.of({ type: subjectType, id: subjectId }, bookingRef, code);
}
