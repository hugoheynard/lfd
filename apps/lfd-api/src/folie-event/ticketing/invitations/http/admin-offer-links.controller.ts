import type {
  FolieEventCreatedView,
  FolieEventOfferLinkView,
  StaffPermission,
} from "@lfd/backoffice-contracts";
import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  Post,
  UseInterceptors,
} from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AgentRead } from "../../../../platform/agent-reads/agent-read.decorator.js";
import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { StaffPermissions, StaffUserId } from "../../../../platform/auth/staff.decorator.js";
import { Idempotent } from "../../../../platform/shared/http/idempotent.decorator.js";
import { IntentKey } from "../../../../platform/shared/http/intent-key.decorator.js";
import { ZodBody } from "../../../../platform/shared/http/zod-body.pipe.js";
import { TicketingKeysMissingInterceptor } from "../../keys/http/keys-missing.interceptor.js";
import { CloseOfferLinkCommand } from "../application/close-offer-link.js";
import { ListOfferLinksQuery } from "../application/list-offer-links.js";
import { OpenOfferLinkCommand } from "../application/open-offer-link.js";
import { offerLinkSchema, type OfferLinkBody } from "./offer-link-payloads.js";

/**
 * **Les liens d'invitation** (`plan-outils-equipe.md`, § 8), sous
 * `/folie-event/admin` et le droit d'offrir des billets, celui des inscrits : un
 * lien offre à l'avance. Un événement d'une autre société répond 404.
 */
@Controller("admin")
@AdminSurface("folie_event_guests")
@UseInterceptors(TicketingKeysMissingInterceptor)
export class AdminOfferLinksController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  @Get("events/:id/offer-links")
  @Header("Cache-Control", "no-store")
  @AgentRead(
    "Les liens d'invitation d'un événement de Folie Events : motif, places données et maximum, fin, qui l'a créé",
  )
  list(
    @Param("id") id: string,
    @StaffUserId() staffUserId: string,
    @StaffPermissions() permissions: readonly StaffPermission[],
  ): Promise<readonly FolieEventOfferLinkView[]> {
    return this.queries.execute<ListOfferLinksQuery, readonly FolieEventOfferLinkView[]>(
      new ListOfferLinksQuery(id, staffUserId, permissions.includes("folie_event_guests:write")),
    );
  }

  @Post("events/:id/offer-links")
  async open(
    @Param("id") id: string,
    @Body(new ZodBody(offerLinkSchema)) body: OfferLinkBody,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<FolieEventCreatedView> {
    return {
      id: await this.commands.execute<OpenOfferLinkCommand, string>(
        new OpenOfferLinkCommand(id, body, staffUserId, intentKey),
      ),
    };
  }

  @Post("offer-links/:linkId/close")
  @HttpCode(204)
  @Idempotent("par nature : un lien fermé le reste ; refait, le geste n'écrit rien")
  async close(@Param("linkId") linkId: string, @StaffUserId() staffUserId: string): Promise<void> {
    await this.commands.execute<CloseOfferLinkCommand, void>(
      new CloseOfferLinkCommand(linkId, staffUserId),
    );
  }
}
