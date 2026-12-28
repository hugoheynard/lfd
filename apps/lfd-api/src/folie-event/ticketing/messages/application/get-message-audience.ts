import type { FolieEventMessageAudienceView } from "@lfd/backoffice-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { CompanyWalls, DoorSessions } from "../../../programme/channels/index.js";
import { MESSAGES_PER_HOUR } from "../domain/delivery-pace.js";
import { MessageTargetNotFoundError } from "../domain/message-errors.js";
import { MessageAudience } from "../domain/ports/message-audience.js";

export class GetMessageAudienceQuery {
  constructor(
    readonly eventId: string,
    readonly sessionId: string,
    readonly staffUserId: string,
  ) {}
}

/** **À combien d'adresses un message partirait**, maintenant : un nombre, jamais qui. */
@QueryHandler(GetMessageAudienceQuery)
export class GetMessageAudienceHandler implements IQueryHandler<
  GetMessageAudienceQuery,
  FolieEventMessageAudienceView
> {
  constructor(
    private readonly walls: CompanyWalls,
    private readonly sessions: DoorSessions,
    private readonly audience: MessageAudience,
  ) {}

  /** @throws {MessageTargetNotFoundError} la séance n'est pas de cet événement, ou hors du mur. */
  async execute(query: GetMessageAudienceQuery): Promise<FolieEventMessageAudienceView> {
    const wall = await this.walls.of(query.staffUserId);
    const session = await this.sessions.of(query.sessionId, wall.legalEntityIds);
    if (session?.eventId !== query.eventId) {
      throw new MessageTargetNotFoundError();
    }
    const count = await this.audience.count(query.sessionId, session.legalEntityId);
    return { ...count, perHour: MESSAGES_PER_HOUR };
  }
}
