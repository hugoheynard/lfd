import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import type { PlanTarget } from "../../plan/application/plan-desk.js";
import { ServiceDesk } from "./service-desk.js";

export class EraseCelebrationCommand {
  constructor(
    readonly target: PlanTarget,
    readonly bookingRef: string,
  ) {}
}

/** La réservation ne fête plus rien. Déjà effacée, rien ne s'écrit. */
@CommandHandler(EraseCelebrationCommand)
export class EraseCelebrationHandler implements ICommandHandler<EraseCelebrationCommand, void> {
  constructor(private readonly desk: ServiceDesk) {}

  execute({ target, bookingRef }: EraseCelebrationCommand): Promise<void> {
    return this.desk.keepCelebration(target, bookingRef, () => null);
  }
}
