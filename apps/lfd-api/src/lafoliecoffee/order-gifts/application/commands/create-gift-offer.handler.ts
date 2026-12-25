import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { DomainEventPublisher } from "../../../../platform/events/domain-event-publisher.js";
import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { intentSubject } from "../../../../platform/intent/intent-subject.js";
import { CREATED_ID_REPLAY, OncePerIntent } from "../../../../platform/intent/once-per-intent.js";
import { Clock } from "../../../../platform/time/clock.js";
import { GiftOffer } from "../../domain/entities/gift-offer.js";
import { GiftOfferCreatedEvent } from "../../domain/events/gift-offer.events.js";
import { GiftOfferRepository } from "../../domain/ports/gift-offer.repository.js";
import { GiftOfferTermsCheck } from "../services/gift-offer-terms-check.js";
import { CreateGiftOfferCommand } from "./create-gift-offer.command.js";
import { journalTerms } from "./gift-offer-writing.js";

/** **Crée** une offre cadeau, et rend son identifiant. Elle sert dès son début. */
@CommandHandler(CreateGiftOfferCommand)
export class CreateGiftOfferHandler implements ICommandHandler<CreateGiftOfferCommand, string> {
  constructor(
    private readonly offers: GiftOfferRepository,
    private readonly check: GiftOfferTermsCheck,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
    private readonly events: DomainEventPublisher,
    private readonly uow: UnitOfWork,
    private readonly intents: OncePerIntent,
  ) {}

  execute(command: CreateGiftOfferCommand): Promise<string> {
    return this.intents.runSealed(
      {
        actorId: command.staffUserId,
        key: command.intentKey,
        gesture: "order_gifts.offer.create",
        subject: intentSubject("order_gift_offer", command.terms),
      },
      CREATED_ID_REPLAY,
      (seal) => this.create(command, seal),
    );
  }

  private async create(
    command: CreateGiftOfferCommand,
    seal: (id: string) => Promise<void>,
  ): Promise<string> {
    const offer = GiftOffer.create(
      { id: this.ids.next(), createdBy: command.staffUserId, createdAt: this.clock.now() },
      command.terms,
    );
    const label = await this.check.ensureOffered(offer);
    await this.uow.run(async () => {
      await this.offers.add(offer);
      await this.events.publishTraced(
        new GiftOfferCreatedEvent({ id: offer.id, label }, journalTerms(offer.snapshot())),
      );
      await seal(offer.id);
    });
    return offer.id;
  }
}
