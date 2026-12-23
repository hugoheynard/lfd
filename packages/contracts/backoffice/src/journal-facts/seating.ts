import { z } from "zod";

import { count, fact, payload, type JournalFactFamily } from "./fact.js";

/**
 * **Le plan de table** (`documentation/folie-event/plan-de-table.md`, § 10).
 * Écrits par les handlers de `seating/`, dans la transaction du geste.
 *
 * 🔴 Aucun nom, de convive, de salle ou de soirée : le bloc ne connaît pas la
 * société de son sujet, donc le journal ne sait pas cacher ces faits à l'équipe
 * d'une autre. Ils citent des références opaques et des nombres.
 */
const onRoom = () =>
  fact(
    payload({
      placeType: z.string().min(1),
      placeId: z.string().min(1),
      tableCount: count(),
      seatCount: count(),
    }),
  );

/** Un geste sur un plan : `planSubjectType` nomme l'application qui en répond. */
const onPlan = (extra: Readonly<Record<string, z.ZodType>> = {}) =>
  fact(payload({ planSubjectType: z.string().min(1), ...extra }));

/** Une table, par son numéro. */
const onTable = () => onPlan({ tableNumber: z.number().int(), seatCount: count() });

export const SEATING_FACTS = {
  "seating_room.drawn": onRoom(),
  "seating_room.corrected": onRoom(),
  "seating_room.archived": onRoom(),
  "seating_room.restored": onRoom(),
  /** `roomId` : la salle copiée ; `null` : une salle vide. */
  "seating_plan.opened": onPlan({
    roomId: z.string().min(1).nullable(),
    tableCount: count(),
    seatCount: count(),
  }),
  "seating_plan.configured": onPlan({
    seatedCategoryCount: count(),
    servesMeal: z.boolean(),
    guestDeadlineHours: count(),
  }),
  "seating_plan.table_added": onTable(),
  "seating_plan.table_changed": onTable(),
  "seating_plan.table_removed": onTable(),
  "seating_plan.bookings_placed": onPlan({
    bookingCount: count(),
    guestCount: count(),
    tableNumbers: z.array(z.number().int()),
  }),
  "seating_plan.guest_moved": onPlan({
    tableNumber: z.number().int(),
    seatNumber: z.number().int(),
  }),
  "seating_plan.bookings_released": onPlan({ bookingCount: count(), guestCount: count() }),
  "seating_plan.party_formed": onPlan({ bookingCount: count(), locked: z.boolean() }),
  "seating_plan.party_locked": onPlan(),
  "seating_plan.party_unlocked": onPlan(),
  "seating_plan.booking_detached": onPlan(),
  /**
   * 🔴 Une donnée de SANTÉ : enregistrée ou effacée, jamais laquelle, ni de quel
   * convive. Le sujet du fait est le plan.
   */
  "seating_guest_allergies.recorded": onPlan(),
  "seating_guest_allergies.erased": onPlan(),
  "seating_celebration.recorded": onPlan(),
  "seating_celebration.erased": onPlan(),
} as const satisfies JournalFactFamily;
