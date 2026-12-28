import {
  FOLIE_EVENT_ACCESS_HEADER,
  type FolieEventGuestLinkView,
  type FolieEventPartyCodeView,
  type FolieEventPartyJoinedView,
  type FolieEventTableView,
} from "@lfd/folie-event-contracts";
import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";
import { Throttle } from "@nestjs/throttler";

import { Public } from "../../../../platform/auth/public.decorator.js";
import { Idempotent } from "../../../../platform/shared/http/idempotent.decorator.js";
import { ZodBody } from "../../../../platform/shared/http/zod-body.pipe.js";
import { TicketingKeysMissingInterceptor } from "../../keys/http/keys-missing.interceptor.js";
import { CelebrateBookingCommand } from "../application/celebrate-booking.js";
import { CreatePartyCodeCommand } from "../application/create-party-code.js";
import { EraseBookingCelebrationCommand } from "../application/erase-booking-celebration.js";
import { GetMyTableQuery } from "../application/get-my-table.js";
import { JoinPartyCommand } from "../application/join-party.js";
import { NameGuestCommand } from "../application/name-guest.js";
import { RenewGuestLinkCommand } from "../application/renew-guest-link.js";
import { headerToken } from "./header-token.js";
import { PublicClientGuard } from "./public-client.guard.js";
import {
  celebrateSchema,
  joinPartySchema,
  nameGuestSchema,
  type CelebrateBody,
  type JoinPartyBody,
  type NameGuestBody,
} from "./table-payloads.js";

/** Par IP : de quoi préparer sa table, pas de quoi essayer des jetons. */
const REQUESTS_PER_IP = 30;
/** Par IP : de quoi se reprendre, pas de quoi essayer des codes. */
const CODES_PER_IP = 5;
const MINUTE_MS = 60_000;

/**
 * **La table de l'acheteur** (`plan-de-table.md`, § 4, § 5 et § 10), sans compte : le
 * jeton de ses billets dans l'en-tête `X-Folie-Event-Access-Token`. Un jeton absent ou
 * faux, et le billet d'une autre commande, répondent le même 404.
 */
@Controller("public/tickets")
@Public()
@UseGuards(PublicClientGuard)
@UseInterceptors(TicketingKeysMissingInterceptor)
@Throttle({ default: { limit: REQUESTS_PER_IP, ttl: MINUTE_MS } })
export class PublicTableController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  /** 404 aussi quand la soirée n'a pas de plan : l'écran ne montre alors rien. */
  @Get("table")
  @Header("Cache-Control", "no-store")
  table(
    @Headers(FOLIE_EVENT_ACCESS_HEADER) access: string | undefined,
  ): Promise<FolieEventTableView> {
    return this.queries.execute<GetMyTableQuery, FolieEventTableView>(
      new GetMyTableQuery(headerToken(access)),
    );
  }

  @Post("table/code")
  @HttpCode(HttpStatus.OK)
  @Header("Cache-Control", "no-store")
  @Idempotent("par nature : un code par réservation (clé primaire) ; redemandé, il est relu")
  code(
    @Headers(FOLIE_EVENT_ACCESS_HEADER) access: string | undefined,
  ): Promise<FolieEventPartyCodeView> {
    return this.commands.execute<CreatePartyCodeCommand, FolieEventPartyCodeView>(
      new CreatePartyCodeCommand(headerToken(access)),
    );
  }

  @Post("table/join")
  @HttpCode(HttpStatus.OK)
  @Header("Cache-Control", "no-store")
  @Throttle({ default: { limit: CODES_PER_IP, ttl: MINUTE_MS } })
  @Idempotent(
    "par nature : déjà réunies, ou la même demande déjà en attente (unicité partielle en SQL), rien ne s'écrit",
  )
  join(
    @Headers(FOLIE_EVENT_ACCESS_HEADER) access: string | undefined,
    @Body(new ZodBody(joinPartySchema)) { code }: JoinPartyBody,
  ): Promise<FolieEventPartyJoinedView> {
    return this.commands.execute<JoinPartyCommand, FolieEventPartyJoinedView>(
      new JoinPartyCommand(headerToken(access), code),
    );
  }

  @Put("table/celebration")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Header("Cache-Control", "no-store")
  @Idempotent("pose une célébration : rejouée, la même ne s'écrit pas")
  async celebrate(
    @Headers(FOLIE_EVENT_ACCESS_HEADER) access: string | undefined,
    @Body(new ZodBody(celebrateSchema)) body: CelebrateBody,
  ): Promise<void> {
    await this.commands.execute<CelebrateBookingCommand, void>(
      new CelebrateBookingCommand(headerToken(access), body),
    );
  }

  @Delete("table/celebration")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Header("Cache-Control", "no-store")
  @Idempotent("efface une célébration : déjà effacée, rien ne s'écrit")
  async eraseCelebration(
    @Headers(FOLIE_EVENT_ACCESS_HEADER) access: string | undefined,
  ): Promise<void> {
    await this.commands.execute<EraseBookingCelebrationCommand, void>(
      new EraseBookingCelebrationCommand(headerToken(access)),
    );
  }

  /** Dire qui vient ; vaut pour toute soirée, à table ou non. */
  @Put(":ticketId/attendee")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Header("Cache-Control", "no-store")
  @Idempotent("pose une valeur : rejouée, la même personne ne s'écrit ni ne se journalise")
  async nameGuest(
    @Headers(FOLIE_EVENT_ACCESS_HEADER) access: string | undefined,
    @Param("ticketId") ticketId: string,
    @Body(new ZodBody(nameGuestSchema)) body: NameGuestBody,
  ): Promise<void> {
    await this.commands.execute<NameGuestCommand, void>(
      new NameGuestCommand(headerToken(access), ticketId, body),
    );
  }

  /** Le lien à envoyer au convive ; le précédent ne s'ouvre plus. */
  @Post(":ticketId/guest-link")
  @HttpCode(HttpStatus.OK)
  @Header("Cache-Control", "no-store")
  @Idempotent(
    "par nature : un seul lien vit par billet (`guest_link_rev`) ; rejoué, le lien rendu remplace celui d'avant, et rien ne s'ajoute",
  )
  renewLink(
    @Headers(FOLIE_EVENT_ACCESS_HEADER) access: string | undefined,
    @Param("ticketId") ticketId: string,
  ): Promise<FolieEventGuestLinkView> {
    return this.commands.execute<RenewGuestLinkCommand, FolieEventGuestLinkView>(
      new RenewGuestLinkCommand(headerToken(access), ticketId),
    );
  }
}
