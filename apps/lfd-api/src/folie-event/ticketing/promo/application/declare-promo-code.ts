import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { Clock } from "../../../../platform/time/clock.js";
import { EventTicketTypes } from "../../../programme/channels/index.js";
import { GuestDesk } from "../../shared/application/guest-desk.js";
import { PromoCodeRepository } from "../domain/ports/promo-code.repository.js";
import { PromoCode, type PromoTermsInput } from "../domain/promo-code.js";
import { PromoCodeTakenError } from "../domain/promo-errors.js";
import { PROMO_CODE_FACTS, PROMO_CODE_SUBJECT, promoCodeDetails } from "../domain/promo-facts.js";
import type { FolieEventPromoCodeCreatedView } from "./promo-code.views.js";
import { scopedPromoEvent } from "./promo-support.js";

export class DeclarePromoCodeCommand {
  constructor(
    readonly eventId: string,
    readonly code: string,
    readonly terms: PromoTermsInput,
    readonly staffUserId: string,
  ) {}
}

/**
 * **Créer un code promo** (`plan-e4.md`, § 5.6) pour un événement d'une
 * société que la personne gère. Ses lettres sont uniques parmi les codes en
 * service de l'événement, sans égard à la casse ; le fait part au journal
 * avec le code, dans la même transaction.
 */
@CommandHandler(DeclarePromoCodeCommand)
export class DeclarePromoCodeHandler implements ICommandHandler<
  DeclarePromoCodeCommand,
  FolieEventPromoCodeCreatedView
> {
  constructor(
    private readonly desk: GuestDesk,
    private readonly events: EventTicketTypes,
    private readonly codes: PromoCodeRepository,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
  ) {}

  /**
   * @throws {PromoEventNotFoundError} l'événement n'existe pas, ou est hors du mur.
   * @throws {InvalidPromoCodeError} des lettres, une remise, des tarifs ou une fenêtre invalides.
   * @throws {PromoCodeTakenError} un code en service porte déjà ces lettres.
   */
  async execute(command: DeclarePromoCodeCommand): Promise<FolieEventPromoCodeCreatedView> {
    const { event } = await scopedPromoEvent(
      this.desk,
      this.events,
      command.eventId,
      command.staffUserId,
    );
    const code = PromoCode.declare({
      id: this.ids.next(),
      legalEntityId: event.legalEntityId,
      eventId: event.eventId,
      code: command.code,
      terms: command.terms,
      eventTicketTypeIds: event.ticketTypeIds,
      staffUserId: command.staffUserId,
      at: this.clock.now(),
    });
    const snapshot = code.snapshot();
    await this.desk.write(async () => {
      if (!(await this.codes.add(code))) {
        throw new PromoCodeTakenError(snapshot.code);
      }
      return {
        type: PROMO_CODE_FACTS.declared,
        subjectType: PROMO_CODE_SUBJECT,
        subjectId: snapshot.id,
        subjectLabel: snapshot.code,
        legalEntityId: snapshot.legalEntityId,
        details: promoCodeDetails(snapshot, event.number),
      };
    });
    return { id: snapshot.id };
  }
}
