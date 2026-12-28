import type { FolieEventPublicInvitationView } from "@lfd/folie-event-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { EntityNames } from "../../../../legal-entities/channels/readings/entity-names.js";
import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Clock } from "../../../../platform/time/clock.js";
import { EventNotices, OpenSessions } from "../../../programme/channels/index.js";
import { InvitationNotFoundError } from "../domain/invitation-errors.js";
import { OfferLinkTokens } from "../domain/offer-link-tokens.js";
import { OfferLinkRepository } from "../domain/ports/offer-link.repository.js";

export class GetInvitationQuery {
  constructor(
    /** Le jeton du lien ; `null` : l'en-tête manque. */
    readonly token: string | null,
  ) {}
}

/**
 * **L'invitation qu'un lien ouvre** : la soirée et le tarif, et s'il reste une
 * place. Jamais combien, ni qui l'a créé. Ouvrir le lien ne prend rien : les
 * messageries ouvrent les liens toutes seules.
 */
@QueryHandler(GetInvitationQuery)
export class GetInvitationHandler implements IQueryHandler<
  GetInvitationQuery,
  FolieEventPublicInvitationView
> {
  constructor(
    private readonly tokens: OfferLinkTokens,
    private readonly links: OfferLinkRepository,
    private readonly sessions: OpenSessions,
    private readonly notices: EventNotices,
    private readonly names: EntityNames,
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  /** @throws {InvitationNotFoundError} le jeton n'ouvre rien, ou la séance n'est plus là. */
  async execute({ token }: GetInvitationQuery): Promise<FolieEventPublicInvitationView> {
    const linkId = token === null ? null : this.tokens.open(token);
    const sessionId = linkId === null ? null : await this.links.sessionOf(linkId);
    if (linkId === null || sessionId === null) {
      throw new InvitationNotFoundError();
    }
    return this.uow.run(async () => {
      const open = await this.sessions.of(sessionId);
      const found = await this.links.load(linkId);
      const type = open?.ticketTypes.find(({ id }) => id === found?.link.snapshot().ticketTypeId);
      if (open === null || found === null || type === undefined) {
        throw new InvitationNotFoundError();
      }
      const { startsAt } = open.session;
      const free =
        open.status !== "closed" && found.link.isOpen(found.claimed, startsAt, this.clock.now());
      const notice = await this.notices.of(open.eventId);
      const names = await this.names.namesOf([open.legalEntityId]);
      return {
        state: free ? "open" : "over",
        eventTitle: open.title,
        startsAt: startsAt.toISOString(),
        venueName: open.venueName,
        ticketTypeName: type.name,
        organizer: names.get(open.legalEntityId) ?? "",
        minimumAge: notice?.minimumAge ?? null,
        entryConditions: notice?.entryConditions ?? null,
      };
    });
  }
}
