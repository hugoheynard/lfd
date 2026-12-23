import type { SeatingRef } from "../../../channels/subjects/index.js";
import type { Floor, TableLayout } from "../../../shared/domain/table-layout.js";
import type { Party } from "./party-book.js";
import type { PlanSettings } from "./plan-settings.js";
import type { SeatAssignment } from "./seat-book.js";

export interface PlanTable extends TableLayout {
  readonly id: string;
}

export interface PlanSnapshot extends Floor, PlanSettings {
  readonly subject: SeatingRef;
  readonly tables: readonly PlanTable[];
  readonly assignments: readonly SeatAssignment[];
  readonly parties: readonly Party[];
  readonly version: number;
}

export interface OpeningPlan extends Floor {
  readonly subject: SeatingRef;
  readonly tables: readonly PlanTable[];
  readonly seatedCategoryIds: readonly string[];
}

/** Ce qu'un placement a fait, pour le journal. */
export interface Placement {
  readonly bookingCount: number;
  readonly guestCount: number;
  readonly tableNumbers: readonly number[];
}
