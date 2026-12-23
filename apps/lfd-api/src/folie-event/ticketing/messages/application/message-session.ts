import { Injectable } from "@nestjs/common";

import {
  OpenSessions,
  type CompanyWall,
  type OpenSession,
} from "../../../programme/channels/index.js";
import { MessageEventClosedError, MessageTargetNotFoundError } from "../domain/message-errors.js";

/**
 * La séance à qui l'on écrit, derrière le mur, l'événement en ligne. À appeler
 * dans une transaction : la lecture tient l'événement en partage.
 */
@Injectable()
export class MessageSession {
  constructor(private readonly sessions: OpenSessions) {}

  /**
   * @throws {MessageTargetNotFoundError} inconnue, d'un autre événement, ou hors du mur.
   * @throws {MessageEventClosedError} l'événement n'est ni publié ni suspendu.
   */
  async of(eventId: string, sessionId: string, wall: CompanyWall): Promise<OpenSession> {
    const open = await this.sessions.of(sessionId);
    if (open?.eventId !== eventId || !wall.includes(open.legalEntityId)) {
      throw new MessageTargetNotFoundError();
    }
    if (open.status === "closed") {
      throw new MessageEventClosedError(open.title.fr);
    }
    return open;
  }
}
