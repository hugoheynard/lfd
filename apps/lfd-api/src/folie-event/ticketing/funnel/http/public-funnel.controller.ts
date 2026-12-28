import { Body, Controller, HttpCode, HttpStatus, Post } from "@nestjs/common";
import { CommandBus } from "@nestjs/cqrs";
import { Throttle } from "@nestjs/throttler";

import { Public } from "../../../../platform/auth/public.decorator.js";
import { Idempotent } from "../../../../platform/shared/http/idempotent.decorator.js";
import { ZodBody } from "../../../../platform/shared/http/zod-body.pipe.js";
import { RecordScreenStepsCommand } from "../application/record-screen-steps.js";
import { screenStepsSchema, type ScreenStepsPayload } from "./funnel-payloads.js";

/** Par IP : un écran envoie ses étapes par paquets, quelques fois par minute au plus. */
const CALLS_PER_IP = 30;
const MINUTE_MS = 60_000;

/**
 * **Ce que l'écran d'achat a vu** (`plan-e4.md`, § 5.7), sous
 * `/folie-event/public/funnel` : `viewed` et `selected`, regroupés en un appel.
 * Sans réponse utile (204, même pour une séance inconnue), limité en débit.
 */
@Controller("public/funnel")
@Public()
@Throttle({ default: { limit: CALLS_PER_IP, ttl: MINUTE_MS } })
export class PublicFunnelController {
  constructor(private readonly commands: CommandBus) {}

  @Post()
  @Idempotent(
    "non, et c'est le sens : chaque appel compte un passage de plus. Un compteur anonyme, borné par le débit et par vingt étapes par appel",
  )
  @HttpCode(HttpStatus.NO_CONTENT)
  async record(@Body(new ZodBody(screenStepsSchema)) payload: ScreenStepsPayload): Promise<void> {
    await this.commands.execute<RecordScreenStepsCommand, void>(
      new RecordScreenStepsCommand(payload.steps),
    );
  }
}
