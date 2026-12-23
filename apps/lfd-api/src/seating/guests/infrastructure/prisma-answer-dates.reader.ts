import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import type { SeatingRef } from "../../channels/subjects/index.js";
import { subjectKey } from "../../plan/infrastructure/plan-rows.js";
import { AnswerDatesReader, type AnswerDate } from "../domain/ports/answer-dates.reader.js";

@Injectable()
export class PrismaAnswerDatesReader extends AnswerDatesReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  of(subject: SeatingRef, guestRefs: readonly string[]): Promise<readonly AnswerDate[]> {
    return this.prisma.seatingGuestAllergies.findMany({
      where: { ...subjectKey(subject), guestRef: { in: [...guestRefs] } },
      select: { guestRef: true, personRev: true, answeredAt: true },
    });
  }
}
