import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { DomainEventPublisher } from "../../../../platform/events/domain-event-publisher.js";
import { changesBetween } from "../../../../platform/journal/changes.js";
import { NOTHING_ENGAGED } from "../../domain/entities/gift-offer.js";
import { GiftOfferEditedEvent } from "../../domain/events/gift-offer.events.js";
import { GiftEngagementsReader } from "../../domain/ports/gift-engagements.reader.js";
import { GiftOfferRepository } from "../../domain/ports/gift-offer.repository.js";
import { GiftOfferTermsCheck } from "../services/gift-offer-terms-check.js";
import { EditGiftOfferCommand } from "./edit-gift-offer.command.js";
import { journalTerms, requireLockedOffer } from "./gift-offer-writing.js";

/**
 * **Réécrit** une offre. L'engagement se compte sous le verrou que prend la
 * passation : aucune commande n'en prend une place entre le compte et le nouveau
 * seuil.
 *
 * Rien de changé, rien d'écrit ni de journalisé.
 */
@CommandHandler(EditGiftOfferCommand)
export class EditGiftOfferHandler implements ICommandHandler<EditGiftOfferCommand, void> {
  constructor(
    private readonly offers: GiftOfferRepository,
    private readonly engagements: GiftEngagementsReader,
    private readonly check: GiftOfferTermsCheck,
    private readonly events: DomainEventPublisher,
    private readonly uow: UnitOfWork,
  ) {}

  async execute(command: EditGiftOfferCommand): Promise<void> {
    await this.uow.run(async () => {
      const offer = await requireLockedOffer(this.offers, command.offerId);
      const before = journalTerms(offer.snapshot());
      const standings = await this.engagements.standingsOf([offer.id]);
      offer.revise(command.terms, standings.get(offer.id) ?? NOTHING_ENGAGED);
      const changes = changesBetween(before, journalTerms(offer.snapshot()));
      if (Object.keys(changes).length === 0) {
        return;
      }
      const label = await this.check.ensureOffered(offer);
      await this.offers.save(offer);
      await this.events.publishTraced(new GiftOfferEditedEvent({ id: offer.id, label }, changes));
    });
  }
}
