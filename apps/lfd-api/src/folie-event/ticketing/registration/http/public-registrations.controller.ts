import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import { CommandBus } from "@nestjs/cqrs";
import { Throttle } from "@nestjs/throttler";

import { Public } from "../../../../platform/auth/public.decorator.js";
import { Idempotent } from "../../../../platform/shared/http/idempotent.decorator.js";
import { ZodBody } from "../../../../platform/shared/http/zod-body.pipe.js";
import { TicketingKeysMissingInterceptor } from "../../keys/http/keys-missing.interceptor.js";
import { RegisterCommand } from "../application/register.js";
import { registrationSchema, type RegistrationPayload } from "./registration-payloads.js";
import { RegistrationAddressThrottleGuard } from "./registration-address-throttle.guard.js";

/** Par IP : de quoi s'inscrire à quelques soirées et se reprendre, pas de quoi remplir une salle. */
const REQUESTS_PER_IP = 10;
const MINUTE_MS = 60_000;

/**
 * **S'inscrire à une soirée gratuite** (`plan-e2.md`, § 8.1), sans compte.
 * Adresse : `POST /folie-event/public/events/:slug/registrations`.
 *
 * `202` sans corps, que l'inscription soit neuve, rejouée ou que l'adresse ait
 * déjà ses billets : « vos billets arrivent par e-mail ». Refus : fermée ou
 * complète (409), même identifiant de demande pour un autre contenu (409),
 * soirée inconnue (404), débit dépassé (429), billetterie pas configurée (503).
 * L'adresse est dans le corps, jamais dans l'URL.
 */
@Controller("public/events/:slug/registrations")
@Public()
@UseInterceptors(TicketingKeysMissingInterceptor)
export class PublicRegistrationsController {
  constructor(private readonly commands: CommandBus) {}

  @Post()
  @Idempotent(
    "route publique, sans acteur, idempotente par sa propre clé : le `requestId` de l'écran est unique en base (registration_request_id_key) ; rejoué avec le même contenu il ne fait rien, avec un autre il est refusé (409)",
  )
  @HttpCode(HttpStatus.ACCEPTED)
  @Throttle({ default: { limit: REQUESTS_PER_IP, ttl: MINUTE_MS } })
  @UseGuards(RegistrationAddressThrottleGuard)
  async register(
    @Param("slug") slug: string,
    @Body(new ZodBody(registrationSchema)) payload: RegistrationPayload,
  ): Promise<void> {
    await this.commands.execute<RegisterCommand, void>(new RegisterCommand(slug, payload));
  }
}
