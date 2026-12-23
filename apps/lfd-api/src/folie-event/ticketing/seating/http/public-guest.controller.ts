import type { FolieEventGuestPageView } from "@lfd/folie-event-contracts";
import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Headers,
  HttpCode,
  HttpStatus,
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
import { AnswerAllergiesCommand } from "../application/answer-allergies.js";
import { EraseMyAllergiesCommand } from "../application/erase-my-allergies.js";
import { GetGuestPageQuery } from "../application/get-guest-page.js";
import { NameMyselfCommand } from "../application/name-myself.js";
import { headerToken } from "./header-token.js";
import { PublicClientGuard } from "./public-client.guard.js";
import {
  answerAllergiesSchema,
  nameMyselfSchema,
  type AnswerAllergiesBody,
  type NameMyselfBody,
} from "./table-payloads.js";

/** L'en-tête du lien d'un convive, distinct de celui de l'acheteur : l'un n'ouvre pas l'autre. */
const GUEST_HEADER = "x-folie-event-guest";
/** Par IP : de quoi répondre à plusieurs depuis le même toit, pas de quoi essayer des jetons. */
const REQUESTS_PER_IP = 30;
const MINUTE_MS = 60_000;

/**
 * **La page d'un convive** (`plan-de-table.md`, § 5 et § 11), sans compte : le jeton
 * de SON lien dans l'en-tête `X-Folie-Event-Guest`. Un lien faux, refait depuis, ou
 * d'un billet annulé répondent le même 404.
 */
@Controller("public/guest")
@Public()
@UseGuards(PublicClientGuard)
@UseInterceptors(TicketingKeysMissingInterceptor)
@Throttle({ default: { limit: REQUESTS_PER_IP, ttl: MINUTE_MS } })
export class PublicGuestController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  @Get()
  @Header("Cache-Control", "no-store")
  page(@Headers(GUEST_HEADER) guest: string | undefined): Promise<FolieEventGuestPageView> {
    return this.queries.execute<GetGuestPageQuery, FolieEventGuestPageView>(
      new GetGuestPageQuery(headerToken(guest)),
    );
  }

  @Put("name")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Header("Cache-Control", "no-store")
  @Idempotent("pose un nom : rejoué, le même ne s'écrit pas")
  async name(
    @Headers(GUEST_HEADER) guest: string | undefined,
    @Body(new ZodBody(nameMyselfSchema)) { name }: NameMyselfBody,
  ): Promise<void> {
    await this.commands.execute<NameMyselfCommand, void>(
      new NameMyselfCommand(headerToken(guest), name),
    );
  }

  @Put("allergies")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Header("Cache-Control", "no-store")
  @Idempotent("pose une réponse : rejouée, la même personne dit la même chose et rien ne s'écrit")
  async answer(
    @Headers(GUEST_HEADER) guest: string | undefined,
    @Body(new ZodBody(answerAllergiesSchema)) body: AnswerAllergiesBody,
  ): Promise<void> {
    await this.commands.execute<AnswerAllergiesCommand, void>(
      new AnswerAllergiesCommand(headerToken(guest), body),
    );
  }

  /** Toujours possible, même la date limite passée ou le billet annulé. */
  @Delete("allergies")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Header("Cache-Control", "no-store")
  @Idempotent("efface une réponse : déjà effacée, rien ne s'écrit")
  async eraseAnswer(@Headers(GUEST_HEADER) guest: string | undefined): Promise<void> {
    await this.commands.execute<EraseMyAllergiesCommand, void>(
      new EraseMyAllergiesCommand(headerToken(guest)),
    );
  }
}
