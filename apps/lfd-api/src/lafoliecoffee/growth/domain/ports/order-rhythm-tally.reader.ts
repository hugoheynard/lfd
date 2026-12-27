import type { OrderRhythmSource } from "@lfd/backoffice-contracts";

import type { DaySpan } from "../revenue/revenue-periods.js";
import type { PlacementTally } from "../rhythm/order-rhythm.js";

/** Les passations de commande des sociétés, déjà comptées. */
export abstract class OrderRhythmTallyReader {
  /**
   * Une case par société, jour et heure de passation à Paris. Le périmètre est
   * celui de l'adoption, sans les commandes nées d'un panier récurrent ou
   * planifié, et sans celles de l'équipe sous `client`.
   */
  abstract placements(span: DaySpan, source: OrderRhythmSource): Promise<readonly PlacementTally[]>;
}
