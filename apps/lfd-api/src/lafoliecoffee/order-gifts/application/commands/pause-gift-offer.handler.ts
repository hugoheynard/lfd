import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { DomainEventPublisher } from "../../../../platform/events/domain-event-publisher.js";
import { Clock } from "../../../../platform/time/clock.js";
import { GiftOfferPausedEvent } from "../../domain/events/gift-offer.events.js";
import { GiftOfferRepository } from "../../domain/ports/gift-offer.repository.js";
import { GiftOfferTermsCheck } from "../services/gift-offer-terms-check.js";
import { requireLockedOffer } from "./gift-offer-writing.js";
import { PauseGiftOfferCommand } from "./pause-gift-offer.command.js";

/** **Suspend** : plus aucune commande n'en reçoit ; celles qui l'ont la gardent. */
@CommandHandler(PauseGiftOfferCommand)
export class PauseGiftOfferHandler implements ICommandHandler<PauseGiftOfferCommand, void> {
  constructor(
    private readonly offers: GiftOfferRepository,
    private readonly check: GiftOfferTermsCheck,
    private readonly clock: Clock,
    private readonly events: DomainEventPublisher,
    private readonly uow: UnitOfWork,
  ) {}

  async execute(command: PauseGiftOfferCommand): Promise<void> {
    await this.uow.run(async () => {
      const offer = await requireLockedOffer(this.offers, command.offerId);
      offer.pause(this.clock.now());
      const label = await this.check.labelOf(offer);
      await this.offers.save(offer);
      await this.events.publishTraced(new GiftOfferPausedEvent({ id: offer.id, label }));
    });
  }
}
