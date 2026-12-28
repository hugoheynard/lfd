import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { PaymentMethodsOfEntity } from "../../../../payment/channels/requests/index.js";
import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { Clock } from "../../../../platform/time/clock.js";
import { TermsInForce } from "../../channels/terms-in-force.js";
import { ProgrammeDesk } from "../../shared/application/programme-desk.js";
import type { PriceStepInput } from "../domain/entities/price-ladder.js";
import { TICKET_TYPE_FACTS, TICKET_TYPE_SUBJECT } from "../domain/event-facts.js";
import { EventRepository } from "../domain/ports/event.repository.js";
import { changeEvent } from "./event-support.js";
import { saleReadiness } from "./publication-checks.js";

export class SetTicketTypePriceStepsCommand {
  constructor(
    readonly eventId: string,
    readonly ticketTypeId: string,
    readonly steps: readonly PriceStepInput[],
    /** Un nouveau prix à la main, valable dès maintenant ; `null` : aucun. */
    readonly manualPriceCents: number | null,
    readonly version: number,
    readonly staffUserId: string,
    /** Retire le prix posé à la main : l'échelle écrite d'avance reprend. */
    readonly backToLadder = false,
  ) {}
}

/**
 * Règle l'échelle de prix d'un tarif (`plan-e4.md`, § 5.5) : les marches
 * écrites d'avance, et un changement à la main, daté de l'horloge et signé de
 * la personne. Chaque changement d'échelle laisse son fait, avant et après.
 * En ligne, un tarif rendu payant demande un compte prêt, relu chez `payment`.
 */
@CommandHandler(SetTicketTypePriceStepsCommand)
export class SetTicketTypePriceStepsHandler implements ICommandHandler<
  SetTicketTypePriceStepsCommand,
  void
> {
  constructor(
    private readonly desk: ProgrammeDesk,
    private readonly events: EventRepository,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
    private readonly methods: PaymentMethodsOfEntity,
    private readonly terms: TermsInForce,
  ) {}

  execute(command: SetTicketTypePriceStepsCommand): Promise<void> {
    const { manualPriceCents: priceCents, staffUserId } = command;
    const manual =
      priceCents === null ? null : { priceCents, by: staffUserId, at: this.clock.now() };
    return changeEvent(
      { desk: this.desk, events: this.events, clock: this.clock },
      { id: command.eventId, staffUserId },
      async (event) => {
        const ready = await saleReadiness(this.methods, this.terms, event.legalEntityId);
        const edit = {
          ticketTypeId: command.ticketTypeId,
          steps: command.steps,
          manual,
          backToLadder: command.backToLadder,
        };
        const change = event.setPriceSteps(edit, () => this.ids.next(), command.version, ready);
        return change === null
          ? null
          : {
              type: TICKET_TYPE_FACTS.priceChanged,
              subjectType: TICKET_TYPE_SUBJECT,
              subjectId: change.ticketTypeId,
              subjectLabel: `${change.ticketTypeName} · ${event.title}`,
              legalEntityId: event.legalEntityId,
              details: {
                eventId: event.id,
                number: event.number,
                from: change.from,
                to: change.to,
              },
            };
      },
    );
  }
}
