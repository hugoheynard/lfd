import type {
  FolieEventCreatedView,
  FolieEventMessageAudienceView,
  FolieEventSentMessageView,
} from "@lfd/backoffice-contracts";
import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
  UseInterceptors,
} from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AgentRead } from "../../../../platform/agent-reads/agent-read.decorator.js";
import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../../platform/auth/staff.decorator.js";
import { IntentKey } from "../../../../platform/shared/http/intent-key.decorator.js";
import { ZodBody, ZodQuery } from "../../../../platform/shared/http/zod-body.pipe.js";
import { TicketingKeysMissingInterceptor } from "../../keys/http/keys-missing.interceptor.js";
import { GetMessageAudienceQuery } from "../application/get-message-audience.js";
import { ListEventMessagesQuery } from "../application/list-event-messages.js";
import { SendEventMessageCommand } from "../application/send-event-message.js";
import { SendTestMessageCommand } from "../application/send-test-message.js";
import {
  audienceSchema,
  eventMessageSchema,
  type AudienceQuery,
  type EventMessageBody,
} from "./message-payloads.js";

/**
 * **Écrire aux inscrits** (`documentation/folie-event/plan-outils-equipe.md`,
 * § 7), sous `/folie-event/admin/events` et un droit à part : un message parti ne
 * se reprend pas. Un événement d'une autre société répond 404.
 */
@Controller("admin/events")
@AdminSurface("folie_event_messages")
@UseInterceptors(TicketingKeysMissingInterceptor)
export class AdminEventMessagesController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  @Get(":id/messages")
  @AgentRead(
    "Les messages envoyés aux inscrits d'un événement de Folie Events : le texte, qui, quand, et combien d'e-mails sont demandés",
  )
  list(
    @Param("id") id: string,
    @StaffUserId() staffUserId: string,
  ): Promise<readonly FolieEventSentMessageView[]> {
    return this.queries.execute<ListEventMessagesQuery, readonly FolieEventSentMessageView[]>(
      new ListEventMessagesQuery(id, staffUserId),
    );
  }

  @Get(":id/messages/audience")
  @AgentRead("À combien d'adresses un message aux inscrits d'une séance de Folie Events partirait")
  audience(
    @Param("id") id: string,
    @Query(new ZodQuery(audienceSchema)) { sessionId }: AudienceQuery,
    @StaffUserId() staffUserId: string,
  ): Promise<FolieEventMessageAudienceView> {
    return this.queries.execute<GetMessageAudienceQuery, FolieEventMessageAudienceView>(
      new GetMessageAudienceQuery(id, sessionId, staffUserId),
    );
  }

  @Post(":id/messages")
  async send(
    @Param("id") id: string,
    @Body(new ZodBody(eventMessageSchema)) body: EventMessageBody,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<FolieEventCreatedView> {
    return {
      id: await this.commands.execute<SendEventMessageCommand, string>(
        new SendEventMessageCommand(id, body, staffUserId, intentKey),
      ),
    };
  }

  /** À l'adresse de sa propre fiche, et à aucune autre. */
  @Post(":id/messages/test")
  @HttpCode(204)
  async test(
    @Param("id") id: string,
    @Body(new ZodBody(eventMessageSchema)) body: EventMessageBody,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<void> {
    await this.commands.execute<SendTestMessageCommand, void>(
      new SendTestMessageCommand(id, body, staffUserId, intentKey),
    );
  }
}
