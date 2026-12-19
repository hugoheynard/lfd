import {
  Controller,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  UseInterceptors,
} from "@nestjs/common";
import { CommandBus } from "@nestjs/cqrs";
import { Throttle } from "@nestjs/throttler";

import { Public } from "../../../../platform/auth/public.decorator.js";
import { Idempotent } from "../../../../platform/shared/http/idempotent.decorator.js";
import { TicketingKeysMissingInterceptor } from "../../keys/http/keys-missing.interceptor.js";
import { AskRefundCommand } from "../application/ask-refund.js";

/** L'en-tête du jeton d'accès, le même que « mes billets » : jamais dans l'adresse. */
const ACCESS_HEADER = "x-folie-event-access";
/** Par IP : de quoi demander pour chacun de ses billets, pas de quoi essayer des jetons. */
const REQUESTS_PER_IP = 10;
const MINUTE_MS = 60_000;

function tokenOf(header: string | undefined): string | null {
  const token = header?.trim() ?? "";
  return token === "" ? null : token;
}

/**
 * **Demander le remboursement d'un billet payé** (`plan-e5.md`, § 12.2 q3,
 * § 12.5), sans compte : le jeton du lien « mes billets » dans l'en-tête
 * `X-Folie-Event-Access`. Un jeton absent ou faux, et le billet d'une autre
 * commande, répondent le même 404. La demande attend qu'une personne la
 * valide : rien ne se rembourse ici.
 */
@Controller("public/tickets")
@Public()
@UseInterceptors(TicketingKeysMissingInterceptor)
@Throttle({ default: { limit: REQUESTS_PER_IP, ttl: MINUTE_MS } })
export class PublicRefundWishesController {
  constructor(private readonly commands: CommandBus) {}

  @Post(":ticketId/refund-wish")
  @Idempotent(
    "par nature : une seule demande en attente par billet (unicité partielle en SQL) ; redemandée, rien ne s'écrit",
  )
  @HttpCode(HttpStatus.NO_CONTENT)
  async ask(
    @Headers(ACCESS_HEADER) access: string | undefined,
    @Param("ticketId") ticketId: string,
  ): Promise<void> {
    await this.commands.execute<AskRefundCommand, void>(
      new AskRefundCommand(tokenOf(access), ticketId),
    );
  }
}
