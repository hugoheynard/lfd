import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { Clock } from "../../../../platform/time/clock.js";
import {
  EventCancellationRefunds,
  type EventCancellationRefundsReport,
} from "./event-cancellation-refunds.js";

export class SweepEventCancellationRefundsCommand {}

/**
 * **Reprendre les annulations de soirées** (`plan-e5.md`, § 6.4) : sur le cron
 * de cinq minutes, une tranche de commandes à rembourser. Rejoué, il ne refait
 * rien : une commande remboursée par l'annulation n'est plus due.
 */
@CommandHandler(SweepEventCancellationRefundsCommand)
export class SweepEventCancellationRefundsHandler implements ICommandHandler<
  SweepEventCancellationRefundsCommand,
  EventCancellationRefundsReport
> {
  constructor(
    private readonly refunds: EventCancellationRefunds,
    private readonly clock: Clock,
  ) {}

  execute(): Promise<EventCancellationRefundsReport> {
    return this.refunds.run(this.clock.now());
  }
}
