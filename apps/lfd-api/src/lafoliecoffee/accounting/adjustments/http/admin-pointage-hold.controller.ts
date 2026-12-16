import {
  setPointageHoldPayloadSchema,
  type PointageHoldView,
  type SetPointageHoldPayload,
} from "@lfd/backoffice-contracts";
import { Body, Controller, Get, HttpCode, HttpStatus, Put } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../../platform/auth/staff.decorator.js";
import { Idempotent } from "../../../../platform/shared/http/idempotent.decorator.js";
import { ZodBody } from "../../../../platform/shared/http/zod-body.pipe.js";
import { SetPointageHoldCommand } from "../application/commands/set-pointage-hold.command.js";
import { GetPointageHoldQuery } from "../application/queries/get-pointage-hold.query.js";
import { AgentRead } from "../../../../platform/agent-reads/agent-read.decorator.js";

/**
 * Le réglage **« Le pointage retient la facture »**
 * (`le-pointage-et-les-rattrapages.md`) — un réglage de la comptabilité,
 * sous `b2b_accounting` comme les autres : `GET` lit, `PUT` allume ou éteint
 * (`:write`), journalisé. Éteint, aucune facture n'est retenue faute de
 * pointage ; allumé, tout bon soldé et pas pointé retient la facture de son
 * payeur, quelle que soit sa date.
 */
@Controller("admin/accounting/settings/pointage")
@AdminSurface("b2b_accounting")
export class AdminPointageHoldController {
  constructor(
    private readonly queries: QueryBus,
    private readonly commands: CommandBus,
  ) {}

  @Get()
  @AgentRead("Le réglage qui fait attendre la facture tant que ses bons ne sont pas pointés")
  read(): Promise<PointageHoldView> {
    return this.queries.execute<GetPointageHoldQuery, PointageHoldView>(new GetPointageHoldQuery());
  }

  @Put()
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent(
    "pose un état : rejoué, le même état est trouvé égal et rien n'est écrit ni journalisé",
  )
  async write(
    @StaffUserId() staffUserId: string,
    @Body(new ZodBody(setPointageHoldPayloadSchema)) payload: SetPointageHoldPayload,
  ): Promise<void> {
    await this.commands.execute<SetPointageHoldCommand, void>(
      new SetPointageHoldCommand(payload.holds, staffUserId),
    );
  }
}
