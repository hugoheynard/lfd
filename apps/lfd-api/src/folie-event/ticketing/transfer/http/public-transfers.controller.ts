import {
  FOLIE_EVENT_ACCESS_HEADER,
  type FolieEventAcceptTransferPayload,
  type FolieEventTransferOfferView,
  type FolieEventTransferPayload,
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
  UseInterceptors,
} from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";
import { Throttle } from "@nestjs/throttler";
import { z } from "zod";

import { Public } from "../../../../platform/auth/public.decorator.js";
import { Idempotent } from "../../../../platform/shared/http/idempotent.decorator.js";
import { ZodBody } from "../../../../platform/shared/http/zod-body.pipe.js";
import { TicketingKeysMissingInterceptor } from "../../keys/http/keys-missing.interceptor.js";
import { AcceptTransferCommand } from "../application/accept-transfer.js";
import { GetTransferOfferQuery } from "../application/get-transfer-offer.js";
import { OfferTransferCommand } from "../application/offer-transfer.js";
import { WithdrawTransferCommand } from "../application/withdraw-transfer.js";

/** Par IP : chaque offre envoie un e-mail à une adresse que le donneur choisit. */
const GESTURES_PER_IP = 10;
const READS_PER_IP = 30;
const MINUTE_MS = 60_000;

/** La forme seulement : un nom vide ou une adresse illisible se refusent au domaine, dans ses mots. */
const transferSchema = z.strictObject({
  name: z.string().max(400),
  email: z.string().max(320),
}) satisfies z.ZodType<FolieEventTransferPayload>;

/** Sans corps admis : tant que rien n'est publié, il n'y a rien à cocher. */
const acceptSchema = z
  .strictObject({ termsVersionId: z.string().min(1).max(64).nullable().optional() })
  .nullish() satisfies z.ZodType<FolieEventAcceptTransferPayload | null | undefined>;

function tokenOf(header: string | undefined): string | null {
  const token = header?.trim() ?? "";
  return token === "" ? null : token;
}

/**
 * **Donner et recevoir un billet** (`plan-e6.md`, § 5), sans compte, sous
 * `/folie-event/public`. Le donneur présente le jeton de ses billets, le
 * destinataire celui du lien qu'il a reçu, tous deux dans l'en-tête
 * `X-Folie-Event-Access-Token`. Un jeton absent ou faux, et le billet d'un autre,
 * répondent le même 404.
 */
@Controller("public")
@Public()
@UseInterceptors(TicketingKeysMissingInterceptor)
@Throttle({ default: { limit: GESTURES_PER_IP, ttl: MINUTE_MS } })
export class PublicTransfersController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  @Post("tickets/:ticketId/transfer")
  @Idempotent(
    "par nature : une seule offre vivante par billet (ticket_transfer_one_offered_per_ticket) ; au même destinataire, rien de plus ne part, à un autre elle est refusée (409)",
  )
  @HttpCode(HttpStatus.NO_CONTENT)
  async offer(
    @Headers(FOLIE_EVENT_ACCESS_HEADER) access: string | undefined,
    @Param("ticketId") ticketId: string,
    @Body(new ZodBody(transferSchema)) recipient: FolieEventTransferPayload,
  ): Promise<void> {
    await this.commands.execute<OfferTransferCommand, void>(
      new OfferTransferCommand(tokenOf(access), ticketId, recipient),
    );
  }

  @Delete("tickets/:ticketId/transfer")
  @Idempotent("par nature : sans offre en cours, rien ne change")
  @HttpCode(HttpStatus.NO_CONTENT)
  async withdraw(
    @Headers(FOLIE_EVENT_ACCESS_HEADER) access: string | undefined,
    @Param("ticketId") ticketId: string,
  ): Promise<void> {
    await this.commands.execute<WithdrawTransferCommand, void>(
      new WithdrawTransferCommand(tokenOf(access), ticketId),
    );
  }

  @Get("transfers/offer")
  @Throttle({ default: { limit: READS_PER_IP, ttl: MINUTE_MS } })
  @Header("Cache-Control", "no-store")
  read(
    @Headers(FOLIE_EVENT_ACCESS_HEADER) access: string | undefined,
  ): Promise<FolieEventTransferOfferView> {
    return this.queries.execute<GetTransferOfferQuery, FolieEventTransferOfferView>(
      new GetTransferOfferQuery(tokenOf(access)),
    );
  }

  @Post("transfers/accept")
  @Idempotent("par nature : une offre acceptée ne change plus ; refait, le geste ne fait rien")
  @HttpCode(HttpStatus.NO_CONTENT)
  async accept(
    @Headers(FOLIE_EVENT_ACCESS_HEADER) access: string | undefined,
    @Body(new ZodBody(acceptSchema)) payload: z.infer<typeof acceptSchema>,
  ): Promise<void> {
    await this.commands.execute<AcceptTransferCommand, void>(
      new AcceptTransferCommand(tokenOf(access), payload?.termsVersionId ?? null),
    );
  }
}
