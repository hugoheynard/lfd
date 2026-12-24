import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { PaymentMethodsOfEntity } from "../../../../payment/channels/requests/index.js";
import { Clock } from "../../../../platform/time/clock.js";
import { TermsInForce } from "../../channels/terms-in-force.js";
import { ProgrammeDesk } from "../../shared/application/programme-desk.js";
import type { PaymentSettingsInput } from "../domain/entities/event-payment.js";
import { EVENT_FACTS } from "../domain/event-facts.js";
import { EventRepository } from "../domain/ports/event.repository.js";
import { changeEvent, eventFact } from "./event-support.js";
import { saleReadiness } from "./publication-checks.js";

export class SetEventPaymentCommand {
  constructor(
    readonly id: string,
    readonly payment: PaymentSettingsInput,
    readonly version: number,
    readonly staffUserId: string,
  ) {}
}

/**
 * Règle comment l'événement se paie (`plan-e4.md`, § 5.1) : taux de TVA,
 * durée d'une sélection, sort d'un paiement tardif, moyens et compte. Un
 * événement en ligne doit rester publiable, compte compris : qu'il encaisse
 * pour la société se relit chez `payment` à l'écriture comme à la
 * publication, et `payment` le revérifie à chaque paiement. Rejoué aux mêmes
 * réglages, rien ne s'écrit.
 */
@CommandHandler(SetEventPaymentCommand)
export class SetEventPaymentHandler implements ICommandHandler<SetEventPaymentCommand, void> {
  constructor(
    private readonly desk: ProgrammeDesk,
    private readonly events: EventRepository,
    private readonly clock: Clock,
    private readonly methods: PaymentMethodsOfEntity,
    private readonly terms: TermsInForce,
  ) {}

  execute(command: SetEventPaymentCommand): Promise<void> {
    return changeEvent(
      { desk: this.desk, events: this.events, clock: this.clock },
      command,
      async (event) => {
        const ready = await saleReadiness(this.methods, this.terms, event.legalEntityId);
        const change = event.setPayment(command.payment, command.version, ready);
        return change === null ? null : eventFact(event, EVENT_FACTS.paymentChanged, { ...change });
      },
    );
  }
}
