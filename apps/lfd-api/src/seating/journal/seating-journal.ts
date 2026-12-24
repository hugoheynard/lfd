import type { JournalFactType } from "@lfd/backoffice-contracts/journal-facts";

import { ScopedJournal } from "../../platform/journal/scoped-journal.js";

export type SeatingSubjectType =
  "seating_room" | "seating_setup" | "seating_table_model" | "seating_plan";

/** Des valeurs écrites : elles gardent leur nom. */
export const SEATING_FACTS = {
  roomDrawn: "seating_room.drawn",
  roomCorrected: "seating_room.corrected",
  roomArchived: "seating_room.archived",
  roomRestored: "seating_room.restored",
  setupDrawn: "seating_setup.drawn",
  setupCorrected: "seating_setup.corrected",
  setupArchived: "seating_setup.archived",
  setupRestored: "seating_setup.restored",
  tableModelAdded: "seating_table_model.added",
  tableModelCorrected: "seating_table_model.corrected",
  tableModelArchived: "seating_table_model.archived",
  tableModelRestored: "seating_table_model.restored",
  planOpened: "seating_plan.opened",
  planConfigured: "seating_plan.configured",
  spaceAdded: "seating_plan.space_added",
  spaceLaidOut: "seating_plan.space_laid_out",
  spaceMoved: "seating_plan.space_moved",
  spaceRemoved: "seating_plan.space_removed",
  tableAdded: "seating_plan.table_added",
  tableChanged: "seating_plan.table_changed",
  tableRemoved: "seating_plan.table_removed",
  bookingsPlaced: "seating_plan.bookings_placed",
  guestMoved: "seating_plan.guest_moved",
  bookingsReleased: "seating_plan.bookings_released",
  partyFormed: "seating_plan.party_formed",
  partyLocked: "seating_plan.party_locked",
  partyUnlocked: "seating_plan.party_unlocked",
  bookingDetached: "seating_plan.booking_detached",
  planCarried: "seating_plan.carried",
  codeCreated: "seating_plan.party_code_created",
  partyJoined: "seating_plan.party_joined",
  partyRequested: "seating_plan.party_requested",
  requestAccepted: "seating_plan.party_request_accepted",
  requestDeclined: "seating_plan.party_request_declined",
  allergiesRecorded: "seating_guest_allergies.recorded",
  allergiesErased: "seating_guest_allergies.erased",
  celebrationRecorded: "seating_celebration.recorded",
  celebrationErased: "seating_celebration.erased",
} as const satisfies Readonly<Record<string, JournalFactType>>;

export interface SeatingJournalEntry {
  readonly type: JournalFactType;
  readonly subjectType: SeatingSubjectType;
  readonly subjectId: string;
  readonly payload: Record<string, unknown>;
}

/**
 * **Le journal du plan de table**, bloquant : la trace part dans la transaction
 * du geste.
 *
 * 🔴 Un fait ne porte ni nom de convive, ni nom de salle, de mise en place ou de soirée. Le
 * journal cache une famille de faits par société, et le bloc ne sait pas ce
 * qu'est une société : un nom écrit ici serait lu par l'équipe des autres. Il
 * cite les références opaques et des nombres, jamais un code de tablée. Une allergie est une donnée de
 * santé : son fait dit « enregistrée » ou « effacée », jamais laquelle, ni de qui.
 */
export abstract class SeatingJournal extends ScopedJournal<SeatingJournalEntry> {}
