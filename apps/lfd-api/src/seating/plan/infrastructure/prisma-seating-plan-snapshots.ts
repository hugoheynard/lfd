import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import type { SeatingRef } from "../../channels/subjects/index.js";
import type { PlanSnapshot } from "../domain/entities/plan-snapshot.js";
import { SeatingPlanSnapshots } from "../domain/ports/seating-plan-snapshots.js";
import { readSnapshot, subjectKey } from "./plan-rows.js";

@Injectable()
export class PrismaSeatingPlanSnapshots extends SeatingPlanSnapshots {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  one(subject: SeatingRef): Promise<PlanSnapshot | null> {
    return readSnapshot(this.prisma, subject);
  }

  async tableCounts(
    subjectType: string,
    subjectIds: readonly string[],
  ): Promise<ReadonlyMap<string, number>> {
    const rows = await this.prisma.seatingPlan.findMany({
      where: { subjectType, subjectId: { in: [...subjectIds] } },
      select: { subjectId: true, _count: { select: { tables: true } } },
    });
    return new Map(rows.map(({ subjectId, _count }) => [subjectId, _count.tables]));
  }

  async guestDeadlineHours(subject: SeatingRef): Promise<number | null> {
    const row = await this.prisma.seatingPlan.findUnique({
      where: { subjectType_subjectId: subjectKey(subject) },
      select: { guestDeadlineHours: true },
    });
    return row?.guestDeadlineHours ?? null;
  }
}
