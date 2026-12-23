import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { Clock } from "../../../../platform/time/clock.js";
import { OfferQuotas } from "../../../programme/channels/index.js";
import { GuestDesk } from "../../shared/application/guest-desk.js";
import { OfferLinkNotFoundError } from "../domain/invitation-errors.js";
import { OfferLinkRepository } from "../domain/ports/offer-link.repository.js";
import { EVENT_SUBJECT } from "./open-offer-link.js";

export class CloseOfferLinkCommand {
  constructor(
    readonly linkId: string,
    readonly staffUserId: string,
  ) {}
}

const LINK_CLOSED = "folie_event_event.offer_link_closed";

/** **Fermer un lien d'invitation** : plus personne n'y prend de place, les billets pris restent. */
@CommandHandler(CloseOfferLinkCommand)
export class CloseOfferLinkHandler implements ICommandHandler<CloseOfferLinkCommand, void> {
  constructor(
    private readonly desk: GuestDesk,
    private readonly events: OfferQuotas,
    private readonly links: OfferLinkRepository,
    private readonly clock: Clock,
  ) {}

  /** @throws {OfferLinkNotFoundError} le lien n'existe pas, ou est hors du mur. */
  async execute({ linkId, staffUserId }: CloseOfferLinkCommand): Promise<void> {
    const wall = await this.desk.scopeOf(staffUserId);
    await this.desk.write(async () => {
      const found = await this.links.load(linkId);
      const { eventId, legalEntityId } = found?.link.snapshot() ?? {};
      const event =
        eventId === undefined ? null : await this.events.of(eventId, wall.legalEntityIds);
      if (
        found === null ||
        eventId === undefined ||
        legalEntityId === undefined ||
        event === null
      ) {
        throw new OfferLinkNotFoundError();
      }
      if (!found.link.close(this.clock.now())) {
        return null;
      }
      await this.links.saveClosing(found.link);
      return {
        type: LINK_CLOSED,
        subjectType: EVENT_SUBJECT,
        subjectId: eventId,
        subjectLabel: event.title,
        legalEntityId,
        details: { linkId, claimed: found.claimed },
      };
    });
  }
}
