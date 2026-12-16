import type { PendingStopDecisionsView } from "@lfd/backoffice-contracts";
import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Res,
  StreamableFile,
} from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";
import type { Response } from "express";

import { AdminSurface } from "../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../platform/auth/staff.decorator.js";
import type { StoredDocument } from "../../platform/storage/document-store.js";
import { AuthorizeStopDepositCommand } from "../application/commands/authorize-stop-deposit.command.js";
import { BringStopBackCommand } from "../application/commands/bring-stop-back.command.js";
import { GetDecisionIncidentPhotoQuery } from "../application/queries/get-decision-incident-photo.query.js";
import { GetPendingStopDecisionsQuery } from "../application/queries/get-pending-stop-decisions.query.js";
import { serveStepPhoto } from "./step-photo-http.js";
import { Idempotent } from "../../platform/shared/http/idempotent.decorator.js";
import { AgentRead } from "../../platform/agent-reads/agent-read.decorator.js";

/**
 * **Le commercial décide** (`documentation/livraisons/livreur/a-la-porte.md`,
 * B3, § 10 bis, LB-Q2, LB-Q5).
 *
 * Sous `delivery_decisions` depuis le 2026-10-02 (lot « correctifs de
 * droits ») : la lecture voit la liste et la photo d'un signalement,
 * l'écriture répond — l'action se déduit du verbe. Avant, `b2b_companies:write`
 * gardait tout, lecture comprise : gérer un compte et trancher pendant qu'un
 * livreur attend sont deux métiers. La notification, elle, ne va qu'à qui
 * peut RÉPONDRE (`STOP_DECISION_PERMISSION`, en écriture). Il n'injecte que
 * les bus.
 */
@Controller("admin/delivery/stop-decisions")
@AdminSurface("delivery_decisions")
export class StopDecisionsController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  @Get()
  @AgentRead("Les arrêts où le livreur attend une décision du commercial")
  pending(): Promise<PendingStopDecisionsView> {
    return this.queries.execute<GetPendingStopDecisionsQuery, PendingStopDecisionsView>(
      new GetPendingStopDecisionsQuery(),
    );
  }

  /**
   * La photo d'un signalement à décider — SEULEMENT celle d'un signalement de
   * cet arrêt, sous une décision vivante (le mur est dans la lecture) ; 404
   * sinon. La route des tournées (`delivery_rounds:read`) n'est pas élargie.
   */
  @Get(":stopId/incidents/:incidentId/photo")
  async photo(
    @Param("stopId") stopId: string,
    @Param("incidentId") incidentId: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const photo = await this.queries.execute<GetDecisionIncidentPhotoQuery, StoredDocument>(
      new GetDecisionIncidentPhotoQuery(stopId, incidentId),
    );
    return serveStepPhoto(res, photo);
  }

  /** « Autoriser le dépôt cette fois » — 204, même répétée. */
  @Post(":stopId/allow-drop-off")
  @Idempotent(
    "décision posée : rejouée, le dépôt est déjà autorisé, l'agrégat rend faux et ni l'écriture ni le journal ne partent",
  )
  @HttpCode(HttpStatus.NO_CONTENT)
  async authorize(
    @StaffUserId() staffUserId: string,
    @Param("stopId") stopId: string,
  ): Promise<void> {
    await this.commands.execute<AuthorizeStopDepositCommand, void>(
      new AuthorizeStopDepositCommand(staffUserId, stopId),
    );
  }

  /** « Rapporter » — 204 ; l'arrêt se clôt « rapporté ». */
  @Post(":stopId/bring-back")
  @Idempotent(
    "décision posée : rejouée, l'arrêt est déjà ramené, l'agrégat rend faux et ni l'écriture, ni le journal, ni le fait durable ne partent",
  )
  @HttpCode(HttpStatus.NO_CONTENT)
  async bringBack(
    @StaffUserId() staffUserId: string,
    @Param("stopId") stopId: string,
  ): Promise<void> {
    await this.commands.execute<BringStopBackCommand, void>(
      new BringStopBackCommand(staffUserId, stopId),
    );
  }
}
