import {
  setAdjustmentFourEyesPayloadSchema,
  type AdjustmentFourEyesView,
  type SetAdjustmentFourEyesPayload,
} from "@lfd/backoffice-contracts";
import { Body, Controller, Get, HttpCode, HttpStatus, Put } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../../platform/auth/staff.decorator.js";
import { Idempotent } from "../../../../platform/shared/http/idempotent.decorator.js";
import { ZodBody } from "../../../../platform/shared/http/zod-body.pipe.js";
import { SetAdjustmentFourEyesCommand } from "../application/commands/set-adjustment-four-eyes.command.js";
import { GetAdjustmentFourEyesQuery } from "../application/queries/get-adjustment-four-eyes.query.js";
import { AgentRead } from "../../../../platform/agent-reads/agent-read.decorator.js";

/**
 * Le réglage **« Validation à quatre yeux »**
 * (`le-pointage-et-les-rattrapages.md`) — un réglage de la comptabilité, sous
 * `b2b_accounting` comme celui du pointage : `GET` lit, `PUT` allume ou
 * éteint (`:write`), journalisé. Allumé, un rattrapage d'argent attend une
 * autre personne ; éteint, son auteur l'applique. 409 : éteindre alors que le
 * pointage ne retient pas la facture.
 */
@Controller("admin/accounting/settings/four-eyes")
@AdminSurface("b2b_accounting")
export class AdminAdjustmentFourEyesController {
  constructor(
    private readonly queries: QueryBus,
    private readonly commands: CommandBus,
  ) {}

  @Get()
  @AgentRead("Le réglage de la validation à deux des rattrapages, côté réglages de la comptabilité")
  read(): Promise<AdjustmentFourEyesView> {
    return this.queries.execute<GetAdjustmentFourEyesQuery, AdjustmentFourEyesView>(
      new GetAdjustmentFourEyesQuery(),
    );
  }

  @Put()
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent(
    "pose un état : rejoué, le même état est trouvé égal et rien n'est écrit ni journalisé",
  )
  async write(
    @StaffUserId() staffUserId: string,
    @Body(new ZodBody(setAdjustmentFourEyesPayloadSchema)) payload: SetAdjustmentFourEyesPayload,
  ): Promise<void> {
    await this.commands.execute<SetAdjustmentFourEyesCommand, void>(
      new SetAdjustmentFourEyesCommand(payload.enabled, staffUserId),
    );
  }
}
