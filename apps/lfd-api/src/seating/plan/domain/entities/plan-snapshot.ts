import type { SeatingRef } from "../../../channels/subjects/index.js";
import type { TableLayout } from "../../../shared/domain/table-layout.js";
import type { Party } from "./party-book.js";
import type { PlanSpace, SpaceToPlace } from "./plan-floor.js";
import type { PlanSettings } from "./plan-settings.js";
import type { SeatAssignment } from "./seat-book.js";

export interface PlanTable extends TableLayout {
  readonly id: string;
}

export interface PlanSnapshot extends PlanSettings {
  readonly subject: SeatingRef;
  readonly spaces: readonly PlanSpace[];
  readonly tables: readonly PlanTable[];
  readonly assignments: readonly SeatAssignment[];
  readonly parties: readonly Party[];
  readonly version: number;
}

export interface OpeningPlan {
  readonly subject: SeatingRef;
  readonly space: Omit<SpaceToPlace, "xCm" | "yCm">;
  readonly tables: readonly PlanTable[];
  readonly seatedCategoryIds: readonly string[];
}

/** Ce qu'un espace a apporté ou emporté, pour le journal. */
export interface SpaceTables {
  readonly roomId: string | null;
  readonly tables: readonly PlanTable[];
}

/** Une mise en place copiée pour un espace déjà posé, ses tables dans le repère de l'espace. */
export interface SetupCopy {
  /** `null` : sans table. */
  readonly setup: {
    readonly id: string;
    readonly roomId: string;
    readonly name: string;
  } | null;
  readonly tables: readonly PlanTable[];
}

/** Ce qu'un placement a fait, pour le journal. */
export interface Placement {
  readonly bookingCount: number;
  readonly guestCount: number;
  readonly tableNumbers: readonly number[];
}
