import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { DomainEventPublisher } from "../../../../platform/events/domain-event-publisher.js";
import { Clock } from "../../../../platform/time/clock.js";
import { GiftOfferArchivedEvent } from "../../domain/events/gift-offer.events.js";
import { GiftOfferRepository } from "../../domain/ports/gift-offer.repository.js";
import { GiftOfferTermsCheck } from "../services/gift-offer-terms-check.js";
import { requireLockedOffer } from "./gift-offer-writing.js";
import { ArchiveGiftOfferCommand } from "./archive-gift-offer.command.js";

/** **Archive** : l'offre ne rouvre plus ; les commandes servies gardent leur cadeau. */
@CommandHandler(ArchiveGiftOfferCommand)
export class ArchiveGiftOfferHandler implements ICommandHandler<ArchiveGiftOfferCommand, void> {
  constructor(
    private readonly offers: GiftOfferRepository,
    private readonly check: GiftOfferTermsCheck,
    private readonly clock: Clock,
    private readonly events: DomainEventPublisher,
    private readonly uow: UnitOfWork,
  ) {}

  async execute(command: ArchiveGiftOfferCommand): Promise<void> {
    await this.uow.run(async () => {
      const offer = await requireLockedOffer(this.offers, command.offerId);
      offer.archive(this.clock.now());
      const label = await this.check.labelOf(offer);
      await this.offers.save(offer);
      await this.events.publishTraced(new GiftOfferArchivedEvent({ id: offer.id, label }));
    });
  }
}
