import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { SEATING_FACTS } from "../../journal/seating-journal.js";
import { PlanDesk, type PlanTarget } from "./plan-desk.js";

export class LockSeatingPartyCommand {
  constructor(
    readonly target: PlanTarget,
    readonly partyId: string,
    readonly locked: boolean,
  ) {}
}

/** Verrouille ou déverrouille une tablée. Déjà ainsi, rien ne s'écrit. */
@CommandHandler(LockSeatingPartyCommand)
export class LockSeatingPartyHandler implements ICommandHandler<LockSeatingPartyCommand, void> {
  constructor(private readonly desk: PlanDesk) {}

  execute({ target, partyId, locked }: LockSeatingPartyCommand): Promise<void> {
    return this.desk.change(target, (plan) =>
      plan.setLocked(partyId, locked)
        ? { type: locked ? SEATING_FACTS.partyLocked : SEATING_FACTS.partyUnlocked, details: {} }
        : null,
    );
  }
}
