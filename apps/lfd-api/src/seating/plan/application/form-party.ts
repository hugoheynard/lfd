import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { IdGenerator } from "../../../platform/id/id-generator.js";
import { intentSubject } from "../../../platform/intent/intent-subject.js";
import { CREATED_ID_REPLAY, OncePerIntent } from "../../../platform/intent/once-per-intent.js";
import { SEATING_FACTS } from "../../journal/seating-journal.js";
import { PlanDesk, type PlanTarget } from "./plan-desk.js";

export class FormSeatingPartyCommand {
  constructor(
    readonly target: PlanTarget,
    readonly bookingRefs: readonly string[],
    readonly intentKey: string,
  ) {}
}

/** Réunit des réservations. Déjà réunies, rend leur tablée sans rien écrire. */
@CommandHandler(FormSeatingPartyCommand)
export class FormSeatingPartyHandler implements ICommandHandler<FormSeatingPartyCommand, string> {
  constructor(
    private readonly desk: PlanDesk,
    private readonly ids: IdGenerator,
    private readonly intents: OncePerIntent,
  ) {}

  execute(command: FormSeatingPartyCommand): Promise<string> {
    const { target, bookingRefs, intentKey } = command;
    return this.intents.runSealed(
      {
        actorId: target.staffUserId,
        key: intentKey,
        gesture: "seating.plan.form_party",
        subject: intentSubject("seating-party", target.subject, bookingRefs),
      },
      CREATED_ID_REPLAY,
      (seal) => this.form(command, seal),
    );
  }

  private async form(
    { target, bookingRefs }: FormSeatingPartyCommand,
    seal: (id: string) => Promise<void>,
  ): Promise<string> {
    let partyId = this.ids.next();
    await this.desk.change(
      target,
      (plan) => {
        const { party, changed } = plan.formParty(bookingRefs, partyId);
        partyId = party.id;
        return changed
          ? {
              type: SEATING_FACTS.partyFormed,
              details: { bookingCount: party.bookingRefs.length, locked: party.locked },
            }
          : null;
      },
      () => seal(partyId),
    );
    return partyId;
  }
}
