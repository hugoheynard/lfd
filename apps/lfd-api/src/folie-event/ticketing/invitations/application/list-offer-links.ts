import type { FolieEventOfferLinkView } from "@lfd/backoffice-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { StaffAuthorDirectory } from "../../../../staff/directory/domain/staff-author-directory.js";
import { CompanyWalls, OfferQuotas } from "../../../programme/channels/index.js";
import { OfferLinkNotFoundError } from "../domain/invitation-errors.js";
import { OfferLinksReader } from "../domain/ports/offer-links.reader.js";
import { InvitationLinks } from "./invitation-links.js";

export class ListOfferLinksQuery {
  constructor(
    readonly eventId: string,
    readonly staffUserId: string,
    /** L'adresse d'un lien donne une place : elle ne sort que pour qui peut en offrir. */
    readonly withUrls: boolean,
  ) {}
}

/** **Les liens d'invitation d'un événement**, et combien de places chacun a données. */
@QueryHandler(ListOfferLinksQuery)
export class ListOfferLinksHandler implements IQueryHandler<
  ListOfferLinksQuery,
  readonly FolieEventOfferLinkView[]
> {
  constructor(
    private readonly walls: CompanyWalls,
    private readonly events: OfferQuotas,
    private readonly links: OfferLinksReader,
    private readonly urls: InvitationLinks,
    private readonly authors: StaffAuthorDirectory,
  ) {}

  /** @throws {OfferLinkNotFoundError} l'événement n'existe pas, ou est hors du mur. */
  async execute(query: ListOfferLinksQuery): Promise<readonly FolieEventOfferLinkView[]> {
    const wall = await this.walls.of(query.staffUserId);
    const event = await this.events.of(query.eventId, wall.legalEntityIds);
    if (event === null) {
      throw new OfferLinkNotFoundError();
    }
    const links = await this.links.of(event.eventId, event.legalEntityId);
    const authors = await this.authors.identify(links.map(({ createdBy }) => createdBy));
    return links.map((link) => ({
      id: link.id,
      sessionId: link.sessionId,
      ticketTypeId: link.ticketTypeId,
      reason: link.reason,
      note: link.note,
      maxClaims: link.maxClaims,
      claimed: link.claimed,
      expiresAt: link.expiresAt.toISOString(),
      createdBy: authors.nameOf(link.createdBy),
      createdAt: link.createdAt.toISOString(),
      closedAt: link.closedAt?.toISOString() ?? null,
      url: query.withUrls && link.closedAt === null ? this.urls.urlOf(link.id) : null,
    }));
  }
}
