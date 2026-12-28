import type { SeatingRef } from "../subjects/index.js";

export interface GuestSeat {
  readonly tableNumber: number;
  readonly seatNumber: number;
}

/** **Où sont assis les convives**, pour les accueillir : deux numéros, rien d'autre. */
export abstract class GuestSeatsReader {
  /** Par référence de convive, les vivants seulement ; vide : pas de plan, ou personne de placé. */
  abstract of(subject: SeatingRef): Promise<ReadonlyMap<string, GuestSeat>>;
}
