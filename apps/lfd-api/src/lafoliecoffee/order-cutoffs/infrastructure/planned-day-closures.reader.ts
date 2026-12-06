import { Injectable } from "@nestjs/common";

import { Clock } from "../../../platform/time/clock.js";
import { PlannedDayClosures } from "../../../recurring/channels/commerce/index.js";
import { OrderDeadline } from "../application/deadline/order-deadline.js";

/**
 * Le commerce sert au planificateur **la fermeture générale** de chaque jour,
 * demandée au délai de commande (`OrderDeadline.generalRuleLimits`) : la
 * limite de la règle générale, pas la fin du rattrapage — une machine ne
 * dépense jamais de dérogation.
 */
@Injectable()
export class CommercePlannedDayClosures extends PlannedDayClosures {
  constructor(
    private readonly deadline: OrderDeadline,
    private readonly clock: Clock,
  ) {
    super();
  }

  async closuresOf(days: readonly string[]): Promise<ReadonlyMap<string, Date | null>> {
    if (days.length === 0) {
      return new Map();
    }
    return this.deadline.generalRuleLimits(days, this.clock.now());
  }
}
