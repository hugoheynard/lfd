import type { FolieEventPublicTicketsView } from "../application/ticket.views.js";
import {
  Controller,
  Get,
  Header,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  UseInterceptors,
} from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";
import { Throttle } from "@nestjs/throttler";

import { Public } from "../../../../platform/auth/public.decorator.js";
import { Idempotent } from "../../../../platform/shared/http/idempotent.decorator.js";
import { TicketingKeysMissingInterceptor } from "../../keys/http/keys-missing.interceptor.js";
import { ListMyTicketsQuery } from "../application/list-my-tickets.js";
import { ReturnTicketCommand } from "../application/return-ticket.js";

/**
 * L'en-tête du jeton d'accès. Le lien d'accès le porte dans son fragment
 * (`…/billets#<jeton>`), que le navigateur n'envoie jamais : l'écran le lit
 * et le pose ici. Jamais dans l'adresse, donc jamais dans un journal.
 */
const ACCESS_HEADER = "x-folie-event-access";
/** Par IP : de quoi relire ses billets, pas de quoi essayer des jetons. */
const REQUESTS_PER_IP = 30;
const MINUTE_MS = 60_000;

function tokenOf(header: string | undefined): string | null {
  const token = header?.trim() ?? "";
  return token === "" ? null : token;
}

/**
 * **Mes billets** (`plan-e2.md`, § 8.1), sans compte : le jeton du lien
 * d'accès dans l'en-tête `X-Folie-Event-Access`. Un jeton absent ou faux, et
 * le billet d'une autre inscription, répondent le même 404.
 */
@Controller("public/tickets")
@Public()
@UseInterceptors(TicketingKeysMissingInterceptor)
@Throttle({ default: { limit: REQUESTS_PER_IP, ttl: MINUTE_MS } })
export class PublicTicketsController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  /** `no-store` : des billets personnels ne se gardent dans aucun cache. */
  @Get()
  @Header("Cache-Control", "no-store")
  list(@Headers(ACCESS_HEADER) access: string | undefined): Promise<FolieEventPublicTicketsView> {
    return this.queries.execute<ListMyTicketsQuery, FolieEventPublicTicketsView>(
      new ListMyTicketsQuery(tokenOf(access)),
    );
  }

  /** « Je ne viens plus » : la place revient à la vente. */
  @Post(":ticketId/cancel")
  @Idempotent(
    "par nature : un billet déjà annulé ne change plus (UPDATE … WHERE state = 'valid'), et seule la ligne réellement annulée rend sa place",
  )
  @HttpCode(HttpStatus.NO_CONTENT)
  async cancel(
    @Headers(ACCESS_HEADER) access: string | undefined,
    @Param("ticketId") ticketId: string,
  ): Promise<void> {
    await this.commands.execute<ReturnTicketCommand, void>(
      new ReturnTicketCommand(tokenOf(access), ticketId),
    );
  }
}
