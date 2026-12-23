import type { SeatingRef } from "../../../channels/subjects/index.js";
import type { SeatingPlan } from "../entities/seating-plan.js";
import type { LiveBookings } from "./seating-plan.repository.js";

/** La lecture, sans verrou. Les places des billets morts n'y sont plus, et rien ne s'écrit. */
export abstract class SeatingPlanReader {
  /** `null` : le sujet n'a pas de plan. */
  abstract find(subject: SeatingRef, live: LiveBookings): Promise<SeatingPlan | null>;
}
