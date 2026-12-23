import type { SeatingBooking, SeatingRef } from "../../channels/subjects/index.js";
import { SeatingPlan, type PlanSnapshot } from "../../plan/domain/entities/seating-plan.js";

/** Le sujet qui reprend, et ce qu'on y sait de l'ancien. */
export interface CarryingSubject {
  readonly subject: SeatingRef;
  readonly categoryIds: readonly string[];
  readonly live: readonly SeatingBooking[];
  /** L'ancien convive → celui qui le remplace ici ; `null` : une autre date, sans ses convives. */
  readonly replacements: ReadonlyMap<string, string> | null;
}

/**
 * **Le plan repris d'un autre sujet** (`plan-de-table.md`, § 10) : ses tables et ses
 * réglages ; d'un report, aussi ses tablées, leurs verrous et ses places. Un tarif
 * qui n'existe pas ici est écarté. Un convive sans remplaçant laisse sa chaise
 * vide, une réservation morte quitte sa tablée.
 *
 * @param nextId tables et tablées prennent un identifiant neuf : l'ancien plan garde les siens.
 */
export function carriedPlan(
  source: PlanSnapshot,
  { subject, categoryIds, live, replacements }: CarryingSubject,
  nextId: () => string,
): SeatingPlan {
  const known = new Set(categoryIds);
  const tableIds = new Map(source.tables.map(({ id }) => [id, nextId()]));
  return SeatingPlan.rehydrate(
    {
      subject,
      widthCm: source.widthCm,
      lengthCm: source.lengthCm,
      doors: source.doors,
      partitions: source.partitions,
      blocks: source.blocks,
      servesMeal: source.servesMeal,
      guestDeadlineHours: source.guestDeadlineHours,
      seatedCategoryIds: source.seatedCategoryIds.filter((id) => known.has(id)),
      tables: source.tables.flatMap((table) => {
        const id = tableIds.get(table.id);
        return id === undefined ? [] : [{ ...table, id }];
      }),
      assignments: source.assignments.flatMap(({ guestRef, tableId, seatNumber }) => {
        const replacement = replacements?.get(guestRef);
        const id = tableIds.get(tableId);
        return replacement === undefined || id === undefined
          ? []
          : [{ guestRef: replacement, tableId: id, seatNumber }];
      }),
      parties:
        replacements === null ? [] : source.parties.map((party) => ({ ...party, id: nextId() })),
      version: 1,
    },
    live,
  );
}
