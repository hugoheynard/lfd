import {
  FOLIE_EVENT_ACCESS_HEADER,
  type FolieEventListTicketPayload,
} from "@lfd/folie-event-contracts";
import {
  Body,
  Controller,
  Delete,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  UseInterceptors,
} from "@nestjs/common";
import { CommandBus } from "@nestjs/cqrs";
import { Throttle } from "@nestjs/throttler";
import { z } from "zod";

import { Public } from "../../../../platform/auth/public.decorator.js";
import { Idempotent } from "../../../../platform/shared/http/idempotent.decorator.js";
import { ZodBody } from "../../../../platform/shared/http/zod-body.pipe.js";
import { TicketingKeysMissingInterceptor } from "../../keys/http/keys-missing.interceptor.js";
import { ListTicketCommand } from "../application/list-ticket.js";
import { WithdrawListingCommand } from "../application/withdraw-listing.js";

const GESTURES_PER_IP = 10;
const MINUTE_MS = 60_000;

/** La forme seulement : le prix se refuse au domaine, dans ses mots. */
const listingSchema = z.strictObject({
  askedCents: z.number().nullable(),
  termsVersionId: z.string().min(1).max(64).nullable().optional(),
}) satisfies z.ZodType<FolieEventListTicketPayload>;

function tokenOf(header: string | undefined): string | null {
  const token = header?.trim() ?? "";
  return token === "" ? null : token;
}

/**
 * **Mettre son billet en vente, et le retirer** (`plan-e6.md`, § 6.2), sans
 * compte, par le jeton de « mes billets » dans l'en-tête `X-Folie-Event-Access-Token`.
 * Un jeton absent ou faux, et le billet d'un autre, répondent le même 404.
 */
@Controller("public/tickets/:ticketId/resale")
@Public()
@UseInterceptors(TicketingKeysMissingInterceptor)
@Throttle({ default: { limit: GESTURES_PER_IP, ttl: MINUTE_MS } })
export class PublicResaleController {
  constructor(private readonly commands: CommandBus) {}

  @Post()
  @Idempotent(
    "par nature : une seule annonce vivante par billet (resale_listing_one_listed_per_ticket) ; la même rejouée ne fait rien, une autre est refusée (409)",
  )
  @HttpCode(HttpStatus.NO_CONTENT)
  async list(
    @Headers(FOLIE_EVENT_ACCESS_HEADER) access: string | undefined,
    @Param("ticketId") ticketId: string,
    @Body(new ZodBody(listingSchema)) { askedCents, termsVersionId }: FolieEventListTicketPayload,
  ): Promise<void> {
    await this.commands.execute<ListTicketCommand, void>(
      new ListTicketCommand(tokenOf(access), ticketId, askedCents, termsVersionId ?? null),
    );
  }

  @Delete()
  @Idempotent("par nature : sans annonce en cours, rien ne change")
  @HttpCode(HttpStatus.NO_CONTENT)
  async withdraw(
    @Headers(FOLIE_EVENT_ACCESS_HEADER) access: string | undefined,
    @Param("ticketId") ticketId: string,
  ): Promise<void> {
    await this.commands.execute<WithdrawListingCommand, void>(
      new WithdrawListingCommand(tokenOf(access), ticketId),
    );
  }
}
