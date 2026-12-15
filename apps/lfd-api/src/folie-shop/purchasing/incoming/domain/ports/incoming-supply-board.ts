import type { IncomingSupply } from "../../../channels/incoming-supply.reader.js";

/** Tout l'à venir, pour l'écran « ce qui va arriver » : la même règle que la lecture publiée. */
export abstract class IncomingSupplyBoard {
  /** L'arrivée la plus proche d'abord. */
  abstract all(): Promise<readonly IncomingSupply[]>;
}
