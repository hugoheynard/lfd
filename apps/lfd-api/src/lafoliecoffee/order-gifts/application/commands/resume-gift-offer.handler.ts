import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { DomainEventPublisher } from "../../../../platform/events/domain-event-publisher.js";
import { GiftOfferResumedEvent } from "../../domain/events/gift-offer.events.js";
import { GiftOfferRepository } from "../../domain/ports/gift-offer.repository.js";
import { GiftOfferTermsCheck } from "../services/gift-offer-terms-check.js";
import { requireLockedOffer } from "./gift-offer-writing.js";
import { ResumeGiftOfferCommand } from "./resume-gift-offer.command.js";

/** **Reprend** une offre suspendue, si ses dates courent encore. */
@CommandHandler(ResumeGiftOfferCommand)
export class ResumeGiftOfferHandler implements ICommandHandler<ResumeGiftOfferCommand, void> {
  constructor(
    private readonly offers: GiftOfferRepository,
    private readonly check: GiftOfferTermsCheck,
    private readonly events: DomainEventPublisher,
    private readonly uow: UnitOfWork,
  ) {}

  async execute(command: ResumeGiftOfferCommand): Promise<void> {
    await this.uow.run(async () => {
      const offer = await requireLockedOffer(this.offers, command.offerId);
      offer.resume();
      // Reprendre rouvre : ce qu'elle suppose du catalogue se rejuge.
      const label = await this.check.ensureOffered(offer);
      await this.offers.save(offer);
      await this.events.publishTraced(new GiftOfferResumedEvent({ id: offer.id, label }));
    });
  }
}
