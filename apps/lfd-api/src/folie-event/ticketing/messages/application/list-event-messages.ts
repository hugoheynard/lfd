import type { FolieEventSentMessageView } from "@lfd/backoffice-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { StaffAuthorDirectory } from "../../../../staff/directory/domain/staff-author-directory.js";
import { CompanyWalls, OfferQuotas } from "../../../programme/channels/index.js";
import { MessageTargetNotFoundError } from "../domain/message-errors.js";
import { SentMessagesReader } from "../domain/ports/sent-messages.reader.js";

export class ListEventMessagesQuery {
  constructor(
    readonly eventId: string,
    readonly staffUserId: string,
  ) {}
}

/** **Les messages envoyés aux inscrits d'un événement**, et où en est chaque envoi. */
@QueryHandler(ListEventMessagesQuery)
export class ListEventMessagesHandler implements IQueryHandler<
  ListEventMessagesQuery,
  readonly FolieEventSentMessageView[]
> {
  constructor(
    private readonly walls: CompanyWalls,
    private readonly events: OfferQuotas,
    private readonly messages: SentMessagesReader,
    private readonly authors: StaffAuthorDirectory,
  ) {}

  /** @throws {MessageTargetNotFoundError} l'événement n'existe pas, ou est hors du mur. */
  async execute({
    eventId,
    staffUserId,
  }: ListEventMessagesQuery): Promise<readonly FolieEventSentMessageView[]> {
    const wall = await this.walls.of(staffUserId);
    const event = await this.events.of(eventId, wall.legalEntityIds);
    if (event === null) {
      throw new MessageTargetNotFoundError();
    }
    const sent = await this.messages.of(event.eventId, event.legalEntityId);
    const authors = await this.authors.identify(sent.map(({ sentBy }) => sentBy));
    return sent.map(({ id, sessionId, fr, en, sentAt, sentBy, requested, finishedAt }) => ({
      id,
      sessionId,
      fr,
      en,
      sentAt: sentAt.toISOString(),
      sentBy: authors.nameOf(sentBy),
      requested,
      finishedAt: finishedAt?.toISOString() ?? null,
    }));
  }
}
