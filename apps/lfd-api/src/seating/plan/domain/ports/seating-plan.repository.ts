import type { WriteTicket } from "../../../../platform/journal/scoped-journal.js";
import type { SeatingBooking, SeatingRef } from "../../../channels/subjects/index.js";
import type { SeatingPlan } from "../entities/seating-plan.js";

/** Lit les réservations vivantes du sujet, chez son application. */
export type LiveBookings = () => Promise<readonly SeatingBooking[]>;

/** Le port d'écriture : le plan entier entre et sort, le sujet dans chaque requête. */
export abstract class SeatingPlanRepository {
  /**
   * Le plan, sa ligne verrouillée jusqu'à la fin du geste. `live` est appelée
   * APRÈS le verrou : deux gestes qui se suivent voient chacun les billets du
   * moment. `null` : le sujet n'a pas de plan, et `live` n'est pas appelée.
   */
  abstract load(subject: SeatingRef, live: LiveBookings): Promise<SeatingPlan | null>;

  /** @throws {SeatingPlanAlreadyOpenError} quelqu'un l'a ouvert entre-temps. */
  abstract open(plan: SeatingPlan, ticket: WriteTicket): Promise<void>;

  /** Dans la transaction de {@link load}. */
  abstract save(plan: SeatingPlan, ticket: WriteTicket): Promise<void>;
}
