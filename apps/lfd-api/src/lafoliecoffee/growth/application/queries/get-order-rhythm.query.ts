import type { OrderRhythmQuery } from "@lfd/backoffice-contracts";

/** Query **staff** : à quelles heures les clients commandent, et qui est régulier. */
export class GetOrderRhythmQuery {
  constructor(readonly filters: OrderRhythmQuery) {}
}
