import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import type { SeatingRef } from "../../channels/subjects/index.js";
import { subjectKey } from "../../plan/infrastructure/plan-rows.js";
import { ServiceDataEraser, type ErasedCounts } from "../domain/ports/service-data.eraser.js";
import type { HeldData } from "../domain/services/obsolete-data.js";

/** Avant tout sujet : aucun type n'est vide. */
const BEFORE_ALL: SeatingRef = { type: "", id: "" };

@Injectable()
export class PrismaServiceDataEraser extends ServiceDataEraser {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  subjectsAfter(after: SeatingRef | null, limit: number): Promise<readonly SeatingRef[]> {
    const { type, id } = after ?? BEFORE_ALL;
    return this.prisma.$queryRaw<readonly SeatingRef[]>`
      SELECT "subject_type" AS "type", "subject_id" AS "id"
        FROM "seating"."guest_allergies"
       WHERE ("subject_type", "subject_id") > (${type}, ${id})
       UNION
      SELECT "subject_type", "subject_id"
        FROM "seating"."booking_celebration"
       WHERE ("subject_type", "subject_id") > (${type}, ${id})
       ORDER BY 1, 2
       LIMIT ${limit}`;
  }

  async heldBy(subject: SeatingRef): Promise<HeldData> {
    const where = subjectKey(subject);
    const answers = await this.prisma.seatingGuestAllergies.findMany({
      where,
      select: { guestRef: true, personRev: true },
    });
    const celebrations = await this.prisma.seatingBookingCelebration.findMany({
      where,
      select: { bookingRef: true },
    });
    return { answers, bookingRefs: celebrations.map(({ bookingRef }) => bookingRef) };
  }

  async eraseAll(subject: SeatingRef): Promise<ErasedCounts> {
    const where = subjectKey(subject);
    const allergies = await this.prisma.seatingGuestAllergies.deleteMany({ where });
    const celebrations = await this.prisma.seatingBookingCelebration.deleteMany({ where });
    return { allergies: allergies.count, celebrations: celebrations.count };
  }

  async erase(subject: SeatingRef, { answers, bookingRefs }: HeldData): Promise<ErasedCounts> {
    const key = subjectKey(subject);
    let allergies = 0;
    // Une requête par numéro de personne : la nouvelle venue, qui en a un autre,
    // garde la réponse qu'elle vient de donner.
    for (const personRev of new Set(answers.map((answer) => answer.personRev))) {
      const guestRefs = answers.flatMap((answer) =>
        answer.personRev === personRev ? [answer.guestRef] : [],
      );
      const { count } = await this.prisma.seatingGuestAllergies.deleteMany({
        where: { ...key, personRev, guestRef: { in: guestRefs } },
      });
      allergies += count;
    }
    if (bookingRefs.length === 0) {
      return { allergies, celebrations: 0 };
    }
    const { count } = await this.prisma.seatingBookingCelebration.deleteMany({
      where: { ...key, bookingRef: { in: [...bookingRefs] } },
    });
    return { allergies, celebrations: count };
  }
}
