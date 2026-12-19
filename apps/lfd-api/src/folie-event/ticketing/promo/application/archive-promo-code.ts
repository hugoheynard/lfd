import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { Clock } from "../../../../platform/time/clock.js";
import { EventTicketTypes } from "../../../programme/channels/index.js";
import { GuestDesk } from "../../shared/application/guest-desk.js";
import { PromoCodeRepository } from "../domain/ports/promo-code.repository.js";
import { PromoCodeNotFoundError } from "../domain/promo-errors.js";
import { PROMO_CODE_FACTS, PROMO_CODE_SUBJECT } from "../domain/promo-facts.js";
import { scopedPromoEvent } from "./promo-support.js";

export class ArchivePromoCodeCommand {
  constructor(
    readonly eventId: string,
    readonly promoCodeId: string,
    readonly staffUserId: string,
  ) {}
}

/**
 * **Archiver un code promo** (`plan-e4.md`, § 5.6) : il ne se pose plus sur
 * une sélection, et ses lettres se libèrent pour un nouveau code. Il ne
 * s'efface pas ; une sélection qui le porte déjà le garde jusqu'au bout.
 * Rejoué, rien ne change ni ne se journalise.
 */
@CommandHandler(ArchivePromoCodeCommand)
export class ArchivePromoCodeHandler implements ICommandHandler<ArchivePromoCodeCommand, void> {
  constructor(
    private readonly desk: GuestDesk,
    private readonly events: EventTicketTypes,
    private readonly codes: PromoCodeRepository,
    private readonly clock: Clock,
  ) {}

  /**
   * @throws {PromoEventNotFoundError} l'événement n'existe pas, ou est hors du mur.
   * @throws {PromoCodeNotFoundError} le code n'est pas de cet événement.
   */
  async execute(command: ArchivePromoCodeCommand): Promise<void> {
    const { event, legalEntityIds } = await scopedPromoEvent(
      this.desk,
      this.events,
      command.eventId,
      command.staffUserId,
    );
    const at = this.clock.now();
    await this.desk.write(async () => {
      const code = await this.codes.loadForUpdate(command.promoCodeId, legalEntityIds);
      if (code === null || code.snapshot().eventId !== event.eventId) {
        throw new PromoCodeNotFoundError();
      }
      if (!code.archive(command.staffUserId, at)) {
        return null;
      }
      await this.codes.save(code);
      const snapshot = code.snapshot();
      return {
        type: PROMO_CODE_FACTS.archived,
        subjectType: PROMO_CODE_SUBJECT,
        subjectId: snapshot.id,
        subjectLabel: snapshot.code,
        legalEntityId: snapshot.legalEntityId,
        details: { eventId: snapshot.eventId, number: event.number },
      };
    });
  }
}
