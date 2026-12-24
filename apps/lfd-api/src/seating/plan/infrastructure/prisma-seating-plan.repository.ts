import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import type { SeatingRef } from "../../channels/subjects/index.js";
import { layoutOf } from "../../shared/domain/table-layout.js";
import type { PlanSnapshot, PlanTable, SeatingPlan } from "../domain/entities/seating-plan.js";
import {
  SeatingPlanAlreadyOpenError,
  SeatingPlanNotOpenError,
} from "../domain/errors/plan-errors.js";
import {
  SeatingPlanRepository,
  type LiveBookings,
} from "../domain/ports/seating-plan.repository.js";
import { planDifferences, type PlanDifferences } from "./plan-differences.js";
import { readPlan, readSnapshot, subjectKey } from "./plan-rows.js";

/**
 * `load` verrouille la ligne du plan : deux gestes simultanés se suivent, et le
 * second place d'après ce que le premier a laissé.
 */
@Injectable()
export class PrismaSeatingPlanRepository extends SeatingPlanRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async load(subject: SeatingRef, live: LiveBookings): Promise<SeatingPlan | null> {
    await this.prisma.$queryRaw`
      SELECT "version" FROM "seating"."plan"
       WHERE "subject_type" = ${subject.type} AND "subject_id" = ${subject.id}
         FOR UPDATE`;
    return readPlan(this.prisma, subject, live);
  }

  async open(plan: SeatingPlan): Promise<void> {
    const snapshot = plan.toPersistence();
    const key = subjectKey(snapshot.subject);
    // La clé primaire tranche deux ouvertures simultanées : la seconde attend la
    // première, puis n'insère rien.
    const { count } = await this.prisma.seatingPlan.createMany({
      data: [{ ...key, ...planColumns(snapshot) }],
      skipDuplicates: true,
    });
    if (count === 0) {
      throw new SeatingPlanAlreadyOpenError();
    }
    const nothing = { ...snapshot, tables: [], assignments: [], parties: [] };
    await this.take(snapshot.subject, planDifferences(nothing, snapshot));
  }

  async save(plan: SeatingPlan): Promise<void> {
    const after = plan.toPersistence();
    const before = await readSnapshot(this.prisma, after.subject);
    if (before === null) {
      throw new SeatingPlanNotOpenError();
    }
    const changes = planDifferences(before, after);
    await this.prisma.seatingPlan.update({
      where: { subjectType_subjectId: subjectKey(after.subject) },
      data: planColumns(after),
    });
    // Libérer avant de prendre : deux convives peuvent échanger leurs chaises,
    // et une tablée absorber celles d'une autre.
    await this.free(after.subject, changes);
    await this.take(after.subject, changes);
  }

  private async free(subject: SeatingRef, changes: PlanDifferences): Promise<void> {
    const key = subjectKey(subject);
    const { vacated, removedTables, leftParties, removedParties } = changes;
    if (vacated.length > 0) {
      await this.prisma.seatingSeatAssignment.deleteMany({
        where: { ...key, guestRef: { in: vacated.map(({ guestRef }) => guestRef) } },
      });
    }
    if (removedTables.length > 0) {
      await this.prisma.seatingDiningTable.deleteMany({
        where: { ...key, id: { in: removedTables.map(({ id }) => id) } },
      });
    }
    if (leftParties.length > 0) {
      await this.prisma.seatingPartyBooking.deleteMany({
        where: { ...key, bookingRef: { in: leftParties.map(({ bookingRef }) => bookingRef) } },
      });
    }
    if (removedParties.length > 0) {
      await this.prisma.seatingParty.deleteMany({
        where: { ...key, id: { in: removedParties.map(({ id }) => id) } },
      });
    }
  }

  private async take(subject: SeatingRef, changes: PlanDifferences): Promise<void> {
    const key = subjectKey(subject);
    for (const table of changes.changedTables) {
      await this.prisma.seatingDiningTable.updateMany({
        where: { ...key, id: table.id },
        data: tableColumns(table),
      });
    }
    if (changes.addedTables.length > 0) {
      await this.prisma.seatingDiningTable.createMany({
        data: changes.addedTables.map((table) => ({
          id: table.id,
          ...key,
          ...tableColumns(table),
        })),
      });
    }
    if (changes.seated.length > 0) {
      await this.prisma.seatingSeatAssignment.createMany({
        data: changes.seated.map((seat) => ({ ...key, ...seat })),
      });
    }
    for (const { id, locked } of changes.relockedParties) {
      await this.prisma.seatingParty.updateMany({ where: { ...key, id }, data: { locked } });
    }
    if (changes.addedParties.length > 0) {
      await this.prisma.seatingParty.createMany({
        data: changes.addedParties.map(({ id, locked }) => ({ ...key, id, locked })),
      });
    }
    if (changes.joinedParties.length > 0) {
      await this.prisma.seatingPartyBooking.createMany({
        data: changes.joinedParties.map((joined) => ({ ...key, ...joined })),
      });
    }
  }
}

function tableColumns(table: PlanTable) {
  const { sections, closedSeats, ...columns } = layoutOf(table);
  return {
    ...columns,
    sections: sections.map((seats) => [...seats]),
    closedSeats: [...closedSeats],
  };
}

function planColumns(plan: PlanSnapshot) {
  const { spaces, seatedCategoryIds, servesMeal, guestDeadlineHours, version } = plan;
  return {
    spaces: spaces.map(({ doors, partitions, blocks, ...space }) => ({
      ...space,
      doors: doors.map((door) => ({ ...door })),
      partitions: partitions.map((partition) => ({ ...partition })),
      blocks: blocks.map((block) => ({
        ...block,
        leftArm: block.leftArm === null ? null : { ...block.leftArm },
        rightArm: block.rightArm === null ? null : { ...block.rightArm },
        outline: block.outline.map((node) => ({ ...node })),
      })),
    })),
    seatedCategoryIds: [...seatedCategoryIds],
    servesMeal,
    guestDeadlineHours,
    version,
  };
}
