import type {
  SeatingBookingView,
  SeatingPartyView,
  SeatingPlanTableView,
  SeatingPlanView,
} from "@lfd/backoffice-contracts";

import type { SeatingSubject } from "../../channels/subjects/index.js";
import { seatCount } from "../../shared/domain/table-layout.js";
import type { SeatingPlan } from "../domain/entities/seating-plan.js";

/** Ce qui se dessine à côté des tables. 🔴 Aucune allergie. */
export type PlanSurroundings = Pick<SeatingPlanView, "requests" | "celebrations">;

/** Le plan entier, tel que l'écran le dessine. */
export function planView(
  plan: SeatingPlan,
  subject: SeatingSubject,
  { requests, celebrations }: PlanSurroundings,
): SeatingPlanView {
  const { assignments, parties, tables, version, ...rest } = plan.toPersistence();
  const occupants = new Map(
    assignments.map(({ guestRef, tableId, seatNumber }) => [
      `${tableId}#${String(seatNumber)}`,
      guestRef,
    ]),
  );
  return {
    subject: rest.subject,
    label: subject.label,
    place: subject.place,
    widthCm: rest.widthCm,
    lengthCm: rest.lengthCm,
    doors: rest.doors,
    partitions: rest.partitions,
    blocks: rest.blocks,
    categories: subject.categories,
    seatedCategoryIds: rest.seatedCategoryIds,
    servesMeal: rest.servesMeal,
    guestDeadlineHours: rest.guestDeadlineHours,
    tables: tables.map((table): SeatingPlanTableView => ({
      ...table,
      seatList: Array.from({ length: table.seats }, (_, index) => ({
        number: index + 1,
        guestRef: occupants.get(`${table.id}#${String(index + 1)}`) ?? null,
      })),
    })),
    bookings: bookingsOf(plan),
    parties: parties.map((party): SeatingPartyView => ({
      ...party,
      scattered: plan.isScattered(party),
    })),
    requests,
    celebrations,
    capacity: seatCount(tables),
    guestCount: plan.roster.bookings.reduce((total, { guests }) => total + guests.length, 0),
    seatedCount: assignments.length,
    version,
  };
}

function bookingsOf(plan: SeatingPlan): readonly SeatingBookingView[] {
  return plan.roster.bookings.map(({ ref, name, guests }) => ({
    ref,
    name,
    partyId: plan.partyOf(ref)?.id ?? null,
    guests: guests.map((guest) => ({
      ref: guest.ref,
      name: guest.name,
      categoryId: guest.categoryId,
      seat: plan.seatOf(guest.ref),
    })),
  }));
}
