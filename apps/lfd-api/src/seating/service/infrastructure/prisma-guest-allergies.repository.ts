import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import type { SeatingRef } from "../../channels/subjects/index.js";
import { subjectKey } from "../../plan/infrastructure/plan-rows.js";
import type { GuestAllergies } from "../domain/entities/guest-allergies.js";
import { GuestAllergiesRepository } from "../domain/ports/guest-allergies.repository.js";
import { allergiesColumns, toGuestAllergies } from "./service-rows.js";

@Injectable()
export class PrismaGuestAllergiesRepository extends GuestAllergiesRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async load(subject: SeatingRef, guestRef: string): Promise<GuestAllergies | null> {
    const row = await this.prisma.seatingGuestAllergies.findUnique({
      where: { subjectType_subjectId_guestRef: { ...subjectKey(subject), guestRef } },
    });
    return row === null ? null : toGuestAllergies(row);
  }

  async save(answer: GuestAllergies): Promise<void> {
    const key = keyOf(answer);
    const columns = allergiesColumns(answer);
    await this.prisma.seatingGuestAllergies.upsert({
      where: { subjectType_subjectId_guestRef: key },
      create: { ...key, ...columns },
      update: columns,
    });
  }

  async erase(answer: GuestAllergies): Promise<void> {
    await this.prisma.seatingGuestAllergies.deleteMany({ where: keyOf(answer) });
  }
}

function keyOf(answer: GuestAllergies) {
  const { subject, guestRef } = answer.toPersistence();
  return { ...subjectKey(subject), guestRef };
}
