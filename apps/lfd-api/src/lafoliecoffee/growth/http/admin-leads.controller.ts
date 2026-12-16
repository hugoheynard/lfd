import { AdminSurface } from "../../../platform/auth/admin-surface.decorator.js";
import {
  type AdvanceLeadStatusPayload,
  advanceLeadStatusPayloadSchema,
  type CaptureLeadPayload,
  captureLeadPayloadSchema,
  type CreatedLeadResponse,
  type LeadView,
} from "@lfd/backoffice-contracts";
import { Body, Controller, Get, HttpCode, HttpStatus, Param, Patch, Post } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { ZodBody } from "../../../platform/shared/http/zod-body.pipe.js";
import { CaptureLeadCommand } from "../application/commands/capture-lead.command.js";
import { ChangeLeadStatusCommand } from "../application/commands/change-lead-status.command.js";
import { ListLeadsQuery } from "../application/queries/list-leads.query.js";
import { Idempotent } from "../../../platform/shared/http/idempotent.decorator.js";
import { IntentKey } from "../../../platform/shared/http/intent-key.decorator.js";
import { StaffUserId } from "../../../platform/auth/staff.decorator.js";
import { AgentRead } from "../../../platform/agent-reads/agent-read.decorator.js";

/**
 * Surface **staff** des leads cold (démarchage). Saisir un lead + lister la file.
 * Surface staff murée par `@AdminSurface` : identité vérifiée, puis périmètre.
 */
@Controller("admin/leads")
@AdminSurface("b2b_growth")
export class AdminLeadsController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  @Get()
  @AgentRead("Les contacts à démarcher saisis par l'équipe")
  list(): Promise<LeadView[]> {
    return this.queries.execute<ListLeadsQuery, LeadView[]>(new ListLeadsQuery());
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async capture(
    @Body(new ZodBody(captureLeadPayloadSchema)) payload: CaptureLeadPayload,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<CreatedLeadResponse> {
    const id = await this.commands.execute<CaptureLeadCommand, string>(
      new CaptureLeadCommand(payload, staffUserId, intentKey),
    );
    return { id };
  }

  @Patch(":id")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent(
    "un lead ne recule pas et ne repasse pas au même stade : rejouée, la transition est refusée sans rien écrire, et l'activité porte une clé par lead et par stade",
  )
  async changeStatus(
    @Param("id") id: string,
    @Body(new ZodBody(advanceLeadStatusPayloadSchema)) payload: AdvanceLeadStatusPayload,
  ): Promise<void> {
    await this.commands.execute<ChangeLeadStatusCommand, void>(
      new ChangeLeadStatusCommand(id, payload.status),
    );
  }
}
