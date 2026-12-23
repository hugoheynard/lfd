import type { PrismaService } from "../../../platform/database/prisma.service.js";
import type { SeatingRef } from "../../channels/subjects/index.js";
import { readTableShape } from "../../shared/infrastructure/table-shape.js";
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
    widthCm: row.widthCm,
    lengthCm: row.lengthCm,
    seatedCategoryIds: row.seatedCategoryIds,
    servesMeal: row.servesMeal,
    guestDeadlineHours: row.guestDeadlineHours,
    version: row.version,
    tables: row.tables.map(
      ({ id, number, shape, xCm, yCm, widthCm, lengthCm, rotationDeg, seats }) => ({
        id,
        number,
        shape: readTableShape(shape, "seating.dining_table.shape"),
        xCm,
        yCm,
        widthCm,
        lengthCm,
        rotationDeg,
        seats,
      }),
    ),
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

export async function readPlan(
  prisma: PrismaService,
  subject: SeatingRef,
  live: LiveBookings,
): Promise<SeatingPlan | null> {
  const snapshot = await readSnapshot(prisma, subject);
  return snapshot === null ? null : SeatingPlan.rehydrate(snapshot, await live());
}
