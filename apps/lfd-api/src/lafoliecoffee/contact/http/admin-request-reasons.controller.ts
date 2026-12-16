import {
  type CreatedIdResponse,
  requestKindQuerySchema,
  type RequestReasonPayload,
  requestReasonPayloadSchema,
  type RequestReasonView,
} from "@lfd/contracts";
import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
  Query,
} from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";
import { z } from "zod";

import { AdminSurface } from "../../../platform/auth/admin-surface.decorator.js";
import { ZodBody, ZodQuery } from "../../../platform/shared/http/zod-body.pipe.js";
import { ArchiveRequestReasonCommand } from "../application/commands/archive-request-reason.command.js";
import { CreateRequestReasonCommand } from "../application/commands/create-request-reason.command.js";
import { ReviseRequestReasonCommand } from "../application/commands/revise-request-reason.command.js";
import { ListRequestReasonsQuery } from "../application/queries/list-request-reasons.query.js";
import { Idempotent } from "../../../platform/shared/http/idempotent.decorator.js";
import { IntentKey } from "../../../platform/shared/http/intent-key.decorator.js";
import { StaffUserId } from "../../../platform/auth/staff.decorator.js";
import { AgentRead } from "../../../platform/agent-reads/agent-read.decorator.js";

const reasonFilters = z.strictObject({ kind: requestKindQuerySchema });

/**
 * Les **motifs des demandes** au back-office (Réglages › Motifs des demandes,
 * un onglet par `kind`), sous `b2b_request_reasons` depuis le 2026-10-13 ;
 * l'action se déduit du verbe. La lecture publique des formulaires
 * (`GET /request-reasons`) vit dans `ContactController`, hors de ce droit.
 */
@Controller("admin/request-reasons")
@AdminSurface("b2b_request_reasons")
export class AdminRequestReasonsController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  @Get()
  @AgentRead("Les motifs proposés aux clients dans leurs demandes, par type de demande")
  list(
    @Query(new ZodQuery(reasonFilters)) { kind }: z.infer<typeof reasonFilters>,
  ): Promise<RequestReasonView[]> {
    return this.queries.execute<ListRequestReasonsQuery, RequestReasonView[]>(
      new ListRequestReasonsQuery(kind),
    );
  }

  @Post()
  async create(
    @Body(new ZodBody(requestReasonPayloadSchema)) payload: RequestReasonPayload,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<CreatedIdResponse> {
    const id = await this.commands.execute<CreateRequestReasonCommand, string>(
      new CreateRequestReasonCommand(payload, staffUserId, intentKey),
    );
    return { id };
  }

  @Put(":id")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent(
    "pose les valeurs du motif : rejouée, la même requête laisse le même motif, sans journal",
  )
  async revise(
    @Param("id") id: string,
    @Body(new ZodBody(requestReasonPayloadSchema)) payload: RequestReasonPayload,
  ): Promise<void> {
    await this.commands.execute<ReviseRequestReasonCommand, void>(
      new ReviseRequestReasonCommand(id, payload),
    );
  }

  /** Archiver, jamais supprimer : une demande reçue garde son motif. */
  @Post(":id/archive")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent(
    "archive le motif : rejoué, l'entité déjà archivée sort sans toucher sa date et rien ne change",
  )
  async archive(@Param("id") id: string): Promise<void> {
    await this.commands.execute<ArchiveRequestReasonCommand, void>(
      new ArchiveRequestReasonCommand(id),
    );
  }
}
