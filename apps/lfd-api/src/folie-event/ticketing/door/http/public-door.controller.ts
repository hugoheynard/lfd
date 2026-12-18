import type {
  FolieEventDoorOpenedView,
  FolieEventDoorPassView,
} from "../application/door-access.views.js";
import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Post,
  UseGuards,
} from "@nestjs/common";
import { CommandBus } from "@nestjs/cqrs";
import { Throttle } from "@nestjs/throttler";

import { Public } from "../../../../platform/auth/public.decorator.js";
import { Idempotent } from "../../../../platform/shared/http/idempotent.decorator.js";
import { ZodBody } from "../../../../platform/shared/http/zod-body.pipe.js";
import { OpenDoorAccessCommand } from "../application/open-door-access.js";
import type { DoorPass } from "../application/resolve-door-pass.js";
import { CurrentDoorPass, DoorAccessGuard } from "./door-access.guard.js";
import { openDoorSchema, type OpenDoorBody } from "./door-payloads.js";

/** Par IP : de quoi ouvrir les téléphones d'une entrée, pas de quoi essayer des codes. */
const OPENINGS_PER_IP = 10;
/** Par IP : un téléphone qui charge et envoie souvent, pas un essai de jetons à la chaîne. */
const REQUESTS_PER_IP = 120;
const MINUTE_MS = 60_000;

/**
 * **La porte**, sous `/folie-event/door` (`plan-e3.md`, § 7.2) : sans compte,
 * un téléphone tenu par un jeton d'appareil. `open` échange le code
 * d'ouverture contre ce jeton ; les autres routes passent par
 * {@link DoorAccessGuard}. Aucune réponse ne porte d'e-mail, et `no-store` :
 * rien ne se garde dans un cache.
 */
@Controller("door")
@Public()
export class PublicDoorController {
  constructor(private readonly commands: CommandBus) {}

  /** Un code faux, déjà lu ou expiré répond le même 404. */
  @Post("open")
  @HttpCode(HttpStatus.OK)
  @Header("Cache-Control", "no-store")
  @Throttle({ default: { limit: OPENINGS_PER_IP, ttl: MINUTE_MS } })
  @Idempotent(
    "par nature : l'ouverture s'écrit sous condition (UPDATE … WHERE opened_at IS NULL) ; rejouée, elle répond 404 et n'écrit rien",
  )
  open(@Body(new ZodBody(openDoorSchema)) body: OpenDoorBody): Promise<FolieEventDoorOpenedView> {
    return this.commands.execute<OpenDoorAccessCommand, FolieEventDoorOpenedView>(
      new OpenDoorAccessCommand(body.code),
    );
  }

  /** Ce que le jeton ouvre, à cet instant : l'éprouve avant de charger la séance. */
  @Get("access")
  @Header("Cache-Control", "no-store")
  @Throttle({ default: { limit: REQUESTS_PER_IP, ttl: MINUTE_MS } })
  @UseGuards(DoorAccessGuard)
  access(@CurrentDoorPass() pass: DoorPass): FolieEventDoorPassView {
    return {
      label: pass.label,
      canScan: pass.rights.scan,
      canDeposit: pass.rights.deposit,
      scanUntil: pass.scanUntil.toISOString(),
      depositUntil: pass.depositUntil.toISOString(),
    };
  }
}
