import type {
  ChangeCounterFichePromotionAudiencePayload,
  CounterFichePromotionAudienceView,
} from "@lfd/backoffice-contracts";
import { Body, Controller, Get, HttpCode, HttpStatus, Put } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";
import { z } from "zod";

import { AgentRead } from "../../../platform/agent-reads/agent-read.decorator.js";
import { AdminSurface } from "../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../platform/auth/staff.decorator.js";
import { Idempotent } from "../../../platform/shared/http/idempotent.decorator.js";
import { ZodBody } from "../../../platform/shared/http/zod-body.pipe.js";
import { ChangeCounterFicheAudienceCommand } from "../application/commands/change-counter-fiche-audience.command.js";
import { GetCounterFicheAudienceQuery } from "../application/queries/get-counter-fiche-audience.query.js";
import { COUNTER_FICHE_AUDIENCES } from "../domain/counter-fiche-audience.js";

/** La forme seule : la règle (« pas la même valeur ») est celle de l'agrégat. */
const changeCounterFicheAudienceSchema = z.strictObject({
  audience: z.enum(COUNTER_FICHE_AUDIENCES),
}) satisfies z.ZodType<ChangeCounterFichePromotionAudiencePayload>;

/**
 * **Le réglage « Fiches du comptoir » de la page des promotions**
 * (`documentation/promotions/plan-fiche-comptoir-et-promotions.md`) : à
 * quelles promotions a droit une fiche sans compte saisie par l'équipe. Sous
 * `b2b_pricing`, la ressource des promotions : `GET` lit, `PUT` change
 * (`:write`). Aucune migration n'accorde ce droit.
 */
@Controller("admin/promotions/settings/counter-fiche-audience")
@AdminSurface("b2b_pricing")
export class AdminCounterFicheAudienceController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  @Get()
  @AgentRead(
    "À quelles promotions a droit une fiche sans compte saisie au comptoir : inscrits, invités ou ni l'un ni l'autre",
  )
  read(): Promise<CounterFichePromotionAudienceView> {
    return this.queries.execute<GetCounterFicheAudienceQuery, CounterFichePromotionAudienceView>(
      new GetCounterFicheAudienceQuery(),
    );
  }

  /** 409 si le réglage dit déjà cette valeur ; vaut pour les saisies faites après. */
  @Put()
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent(
    "pose une valeur : rejouée, le réglage la dit déjà, l'agrégat refuse (409 CounterFicheAudienceUnchangedError) sous le verrou de sa ligne, avant toute écriture ni tout fait",
  )
  async change(
    @StaffUserId() staffUserId: string,
    @Body(new ZodBody(changeCounterFicheAudienceSchema))
    payload: ChangeCounterFichePromotionAudiencePayload,
  ): Promise<void> {
    await this.commands.execute<ChangeCounterFicheAudienceCommand, void>(
      new ChangeCounterFicheAudienceCommand(payload.audience, staffUserId),
    );
  }
}
