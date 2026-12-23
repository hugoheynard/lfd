import type { FolieEventTicketLinksPayload } from "@lfd/folie-event-contracts";
import { Body, Controller, HttpCode, HttpStatus, Post, UseInterceptors } from "@nestjs/common";
import { CommandBus } from "@nestjs/cqrs";
import { Throttle } from "@nestjs/throttler";
import { z } from "zod";

import { Public } from "../../../../platform/auth/public.decorator.js";
import { Idempotent } from "../../../../platform/shared/http/idempotent.decorator.js";
import { ZodBody } from "../../../../platform/shared/http/zod-body.pipe.js";
import { TicketingKeysMissingInterceptor } from "../../keys/http/keys-missing.interceptor.js";
import { RequestTicketLinksCommand } from "../application/request-ticket-links.js";

/** Par IP : de quoi se reprendre, pas de quoi sonder une liste d'adresses. */
const REQUESTS_PER_IP = 5;
const MINUTE_MS = 60_000;

/** La forme seulement : une adresse illisible ne reçoit rien, et la réponse est la même. */
const ticketLinksSchema = z.strictObject({
  email: z.string().max(320),
  language: z.enum(["fr", "en"]),
}) satisfies z.ZodType<FolieEventTicketLinksPayload>;

type TicketLinksBody = z.infer<typeof ticketLinksSchema>;

/**
 * **Retrouver mes billets** (`plan-e2.md`, § 8.1), sans compte :
 * `POST /folie-event/public/ticket-links`. Toujours `202` sans corps, que
 * l'adresse ait des billets ou non. L'adresse est dans le corps, jamais dans
 * l'URL.
 */
@Controller("public/ticket-links")
@Public()
@UseInterceptors(TicketingKeysMissingInterceptor)
export class PublicTicketLinksController {
  constructor(private readonly commands: CommandBus) {}

  @Post()
  @Idempotent(
    "route publique, sans acteur : la clé de l'e-mail (`fe.links:<empreinte>:<heure>`) n'en fait partir qu'un par adresse et par heure, et la lecture ne change rien",
  )
  @HttpCode(HttpStatus.ACCEPTED)
  @Throttle({ default: { limit: REQUESTS_PER_IP, ttl: MINUTE_MS } })
  async request(@Body(new ZodBody(ticketLinksSchema)) body: TicketLinksBody): Promise<void> {
    await this.commands.execute<RequestTicketLinksCommand, void>(
      new RequestTicketLinksCommand(body.email, body.language),
    );
  }
}
