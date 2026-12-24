import { CorruptedRecordError, isJsonRecord } from "../../../platform/database/json-columns.js";
import type { PrismaService } from "../../../platform/database/prisma.service.js";
import type { SeatingRef } from "../../channels/subjects/index.js";
import {
  readBlocks,
  readDoors,
  readPartitions,
  readTableArrangement,
  readTableSections,
  readTableShape,
} from "../../shared/infrastructure/table-shape.js";
import type { PlanSpace } from "../domain/entities/plan-floor.js";
import { SeatingPlan, type PlanSnapshot } from "../domain/entities/seating-plan.js";
import type { LiveBookings } from "../domain/ports/seating-plan.repository.js";

/** Le sujet, tel que chaque requête le met dans son `where`. */
export function subjectKey({ type, id }: SeatingRef) {
  return { subjectType: type, subjectId: id };
}

/** Le plan tel qu'il est en base, places des billets morts comprises. */
export async function readSnapshot(
  prisma: PrismaService,
  subject: SeatingRef,
): Promise<PlanSnapshot | null> {
  const key = subjectKey(subject);
  const row = await prisma.seatingPlan.findUnique({
    where: { subjectType_subjectId: key },
    include: {
      tables: { include: { assignments: true }, orderBy: { number: "asc" } },
      parties: {
        include: { bookings: { orderBy: { bookingRef: "asc" } } },
        orderBy: { id: "asc" },
      },
    },
  });
  if (row === null) {
    return null;
  }
  return {
    subject,
    spaces: readSpaces(row.spaces),
    seatedCategoryIds: row.seatedCategoryIds,
    servesMeal: row.servesMeal,
    guestDeadlineHours: row.guestDeadlineHours,
    version: row.version,
    tables: row.tables.map((table) => ({
      id: table.id,
      number: table.number,
      shape: readTableShape(table.shape, "seating.dining_table.shape"),
      xCm: table.xCm,
      yCm: table.yCm,
      widthCm: table.widthCm,
      lengthCm: table.lengthCm,
      rotationDeg: table.rotationDeg,
      seats: table.seats,
      arrangement: readTableArrangement(table.arrangement, "seating.dining_table.arrangement"),
      sections: readTableSections(table.sections, "seating.dining_table.sections"),
      closedSeats: table.closedSeats,
      modelId: table.modelId,
    })),
    assignments: row.tables.flatMap(({ assignments }) =>
      assignments.map(({ guestRef, tableId, seatNumber }) => ({ guestRef, tableId, seatNumber })),
    ),
    parties: row.parties.map(({ id, locked, bookings }) => ({
      id,
      locked,
      bookingRefs: bookings.map(({ bookingRef }) => bookingRef),
    })),
  };
}

const SPACES = "seating.plan.spaces";

function readSpaces(value: unknown): readonly PlanSpace[] {
  if (!Array.isArray(value) || value.length === 0 || !value.every(isJsonRecord)) {
    throw new CorruptedRecordError(SPACES);
  }
  return value.map(({ number, name, roomId, setupId, xCm, yCm, widthCm, lengthCm, ...decor }) => {
    if (
      typeof number !== "number" ||
      typeof name !== "string" ||
      (roomId !== null && typeof roomId !== "string") ||
      (setupId !== null && typeof setupId !== "string") ||
      typeof xCm !== "number" ||
      typeof yCm !== "number" ||
      typeof widthCm !== "number" ||
      typeof lengthCm !== "number"
    ) {
      throw new CorruptedRecordError(SPACES);
    }
    return {
      number,
      name,
      roomId,
      setupId,
      xCm,
      yCm,
      widthCm,
      lengthCm,
      doors: readDoors(decor["doors"], SPACES),
      partitions: readPartitions(decor["partitions"], SPACES),
      blocks: readBlocks(decor["blocks"], SPACES),
    };
  });
}

export async function readPlan(
  prisma: PrismaService,
  subject: SeatingRef,
  live: LiveBookings,
): Promise<SeatingPlan | null> {
  const snapshot = await readSnapshot(prisma, subject);
  return snapshot === null ? null : SeatingPlan.rehydrate(snapshot, await live());
}
