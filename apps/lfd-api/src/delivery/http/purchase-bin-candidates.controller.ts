import { type CreatedIdResponse } from "@lfd/contracts";
import {
  type PurchaseBinCandidatePayload,
  purchaseBinCandidatePayloadSchema,
  type PurchaseLibraryListQuery,
  purchaseLibraryListQuerySchema,
  type PurchaseBinCandidatesView,
  type BinTypePayload,
  binTypePayloadSchema,
} from "@lfd/backoffice-contracts";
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

import {
  AdminSurface,
  RequireAlsoPermission,
} from "../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../platform/auth/staff.decorator.js";
import { IntentKey } from "../../platform/shared/http/intent-key.decorator.js";
import { ZodBody, ZodQuery } from "../../platform/shared/http/zod-body.pipe.js";
import { PutPurchaseBinCandidateIntoServiceCommand } from "../application/commands/put-purchase-bin-candidate-into-service.command.js";
import { ArchivePurchaseBinCandidateCommand } from "../application/commands/archive-purchase-bin-candidate.command.js";
import { CorrectPurchaseBinCandidateCommand } from "../application/commands/correct-purchase-bin-candidate.command.js";
import { DeclarePurchaseBinCandidateCommand } from "../application/commands/declare-purchase-bin-candidate.command.js";
import { ReactivatePurchaseBinCandidateCommand } from "../application/commands/reactivate-purchase-bin-candidate.command.js";
import { ListPurchaseBinCandidatesQuery } from "../application/queries/list-purchase-bin-candidates.query.js";
import { Idempotent } from "../../platform/shared/http/idempotent.decorator.js";
import { AgentRead } from "../../platform/agent-reads/agent-read.decorator.js";

/**
 * **La bibliothèque d'achat, formats de bacs candidats** — Livraison → Assistant d'achat
 * (`documentation/livraisons/chargement/plan-bibliotheque-d-achat.md`, lot B1).
 *
 * Les droits du simulateur (B-D6) : lire sous `delivery_rounds:read`, écrire
 * sous `delivery_rounds:write` — le verbe HTTP dit l'action, et il ne ment sur
 * aucune route ici. Archiver et réactiver sont des `POST` nommés. Il n'injecte
 * que les bus.
 */
@Controller("admin/delivery/library/bins")
@AdminSurface("delivery_rounds")
export class PurchaseBinCandidatesController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  /** `?archives=inclure` rend aussi les archivés. */
  @Get()
  @AgentRead("Les formats de bac candidats à l'achat")
  list(
    @Query(new ZodQuery(purchaseLibraryListQuerySchema)) query: PurchaseLibraryListQuery,
  ): Promise<PurchaseBinCandidatesView> {
    return this.queries.execute<ListPurchaseBinCandidatesQuery, PurchaseBinCandidatesView>(
      new ListPurchaseBinCandidatesQuery(query.archives === "inclure"),
    );
  }

  @Post()
  @Idempotent(
    "par unicité : le nom d'un candidat de la bibliothèque est unique ; rejoué, la déclaration est refusée (409 PurchaseCandidateNameTakenError) avant toute écriture",
  )
  @HttpCode(HttpStatus.CREATED)
  async declare(
    @Body(new ZodBody(purchaseBinCandidatePayloadSchema)) payload: PurchaseBinCandidatePayload,
    @StaffUserId() staffUserId: string,
  ): Promise<CreatedIdResponse> {
    const id = await this.commands.execute<DeclarePurchaseBinCandidateCommand, string>(
      new DeclarePurchaseBinCandidateCommand(payload, staffUserId),
    );
    return { id };
  }

  @Put(":id")
  @Idempotent("pose la fiche entière : rejouée, rien ne change et ni écriture ni fait ne partent")
  @HttpCode(HttpStatus.NO_CONTENT)
  async correct(
    @Param("id") id: string,
    @Body(new ZodBody(purchaseBinCandidatePayloadSchema)) payload: PurchaseBinCandidatePayload,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<CorrectPurchaseBinCandidateCommand, void>(
      new CorrectPurchaseBinCandidateCommand(id, payload, staffUserId),
    );
  }

  @Post(":id/archive")
  @Idempotent(
    "transition : rejouée sur un candidat archivé, l'agrégat refuse (409 PurchaseCandidateAlreadyArchivedError) avant toute écriture",
  )
  @HttpCode(HttpStatus.NO_CONTENT)
  async archive(@Param("id") id: string, @StaffUserId() staffUserId: string): Promise<void> {
    await this.commands.execute<ArchivePurchaseBinCandidateCommand, void>(
      new ArchivePurchaseBinCandidateCommand(id, staffUserId),
    );
  }

  @Post(":id/reactivate")
  @Idempotent(
    "transition : rejouée sur un candidat en service, l'agrégat refuse (409 PurchaseCandidateNotArchivedError) avant toute écriture",
  )
  @HttpCode(HttpStatus.NO_CONTENT)
  async reactivate(@Param("id") id: string, @StaffUserId() staffUserId: string): Promise<void> {
    await this.commands.execute<ReactivatePurchaseBinCandidateCommand, void>(
      new ReactivatePurchaseBinCandidateCommand(id, staffUserId),
    );
  }

  /**
   * « Mettre en service » (B-D2) : le corps est la fiche COMPLÈTE du type de
   * bac réel. B-D6 : le droit du simulateur ET celui du catalogue des bacs.
   */
  @Post(":id/put-into-service")
  @RequireAlsoPermission("delivery_settings:write")
  @HttpCode(HttpStatus.CREATED)
  async putIntoService(
    @Param("id") id: string,
    @Body(new ZodBody(binTypePayloadSchema)) payload: BinTypePayload,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<CreatedIdResponse> {
    const binTypeId = await this.commands.execute<
      PutPurchaseBinCandidateIntoServiceCommand,
      string
    >(new PutPurchaseBinCandidateIntoServiceCommand(id, payload, staffUserId, intentKey));
    return { id: binTypeId };
  }
}
