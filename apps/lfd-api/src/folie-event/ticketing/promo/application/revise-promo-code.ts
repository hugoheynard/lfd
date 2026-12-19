import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { EventTicketTypes } from "../../../programme/channels/index.js";
import { GuestDesk } from "../../shared/application/guest-desk.js";
import { PromoCodeRepository } from "../domain/ports/promo-code.repository.js";
import type { PromoTermsInput } from "../domain/promo-code.js";
import { PromoCodeNotFoundError } from "../domain/promo-errors.js";
import { PROMO_CODE_FACTS, PROMO_CODE_SUBJECT, promoCodeDetails } from "../domain/promo-facts.js";
import { scopedPromoEvent } from "./promo-support.js";

export class RevisePromoCodeCommand {
  constructor(
    readonly eventId: string,
    readonly promoCodeId: string,
    readonly terms: PromoTermsInput,
    readonly staffUserId: string,
  ) {}
}

/**
 * **Modifier un code promo** (`plan-e4.md`, § 5.6) : sa remise, ses tarifs,
 * son maximum, sa fenêtre — jamais ses lettres. Le code est relu sous son
 * verrou : son maximum ne descend pas sous les utilisations déjà prises. Une
 * sélection qui le porte garde la remise qu'elle en a recopiée. Rejoué à
 * l'identique, rien ne s'écrit ni ne se journalise.
 */
@CommandHandler(RevisePromoCodeCommand)
export class RevisePromoCodeHandler implements ICommandHandler<RevisePromoCodeCommand, void> {
  constructor(
    private readonly desk: GuestDesk,
    private readonly events: EventTicketTypes,
    private readonly codes: PromoCodeRepository,
  ) {}

  /**
   * @throws {PromoEventNotFoundError} l'événement n'existe pas, ou est hors du mur.
   * @throws {PromoCodeNotFoundError} le code n'est pas de cet événement.
   * @throws {PromoCodeArchivedError} le code est archivé.
   * @throws {PromoCodeMaxBelowUsedError} le maximum passerait sous les utilisations prises.
   * @throws {InvalidPromoCodeError} une remise, des tarifs ou une fenêtre invalides.
   */
  async execute(command: RevisePromoCodeCommand): Promise<void> {
    const { event, legalEntityIds } = await scopedPromoEvent(
      this.desk,
      this.events,
      command.eventId,
      command.staffUserId,
    );
    await this.desk.write(async () => {
      const code = await this.codes.loadForUpdate(command.promoCodeId, legalEntityIds);
      if (code === null || code.snapshot().eventId !== event.eventId) {
        throw new PromoCodeNotFoundError();
      }
      if (!code.revise(command.terms, event.ticketTypeIds)) {
        return null;
      }
      await this.codes.save(code);
      const snapshot = code.snapshot();
      return {
        type: PROMO_CODE_FACTS.revised,
        subjectType: PROMO_CODE_SUBJECT,
        subjectId: snapshot.id,
        subjectLabel: snapshot.code,
        legalEntityId: snapshot.legalEntityId,
        details: promoCodeDetails(snapshot, event.number),
      };
    });
  }
}
