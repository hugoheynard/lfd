import {
  constituteBatchesPayloadSchema,
  rejectBatchByBankPayloadSchema,
  settleOrderOtherwisePayloadSchema,
  type CollectionCycleView,
  type CollectionPreviewView,
  type ConstituteBatchesPayload,
  type ConstitutedBatchesView,
  type RejectBatchByBankPayload,
  type SettleOrderOtherwisePayload,
} from "@lfd/backoffice-contracts";
import { contentDispositionAttachment, sanitiseFileName } from "@lfd/storage";
import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  Res,
} from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";
import { z } from "zod";
import type { Response } from "express";

import { AdminSurface, RequirePermission } from "../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../platform/auth/staff.decorator.js";
import { ZodBody, ZodQuery } from "../../../platform/shared/http/zod-body.pipe.js";
import { CancelCollectionBatchCommand } from "../application/commands/cancel-collection-batch.command.js";
import { ConstituteCollectionBatchesCommand } from "../application/commands/constitute-collection-batches.command.js";
import { DepositCollectionBatchCommand } from "../application/commands/deposit-collection-batch.command.js";
import { RejectCollectionBatchByBankCommand } from "../application/commands/reject-collection-batch-by-bank.command.js";
import { RecordCollectionBatchDownloadCommand } from "../application/commands/record-collection-batch-download.command.js";
import { SettleInvoiceOtherwiseCommand } from "../application/commands/settle-invoice-otherwise.command.js";
import { SettleOrderOtherwiseCommand } from "../application/commands/settle-order-otherwise.command.js";
import {
  ExportCollectionBatchAuditQuery,
  ExportCollectionBatchFileQuery,
  GetCollectionCycleQuery,
  GetCollectionPreviewQuery,
} from "../application/queries/collection-batch-queries.js";
import type { CollectionBatchAudit } from "../application/queries/export-collection-batch-audit.handler.js";
import type { CollectionBatchFile } from "../application/queries/export-collection-batch-file.handler.js";
import { parsePeriodClosure } from "../domain/services/invoicing-closures.js";
import { Idempotent } from "../../../platform/shared/http/idempotent.decorator.js";
import { IntentKey } from "../../../platform/shared/http/intent-key.decorator.js";
import { idFilter } from "../../../platform/shared/http/query-filters.js";
import { AgentRead } from "../../../platform/agent-reads/agent-read.decorator.js";

const entityFilters = z.strictObject({ legalEntityId: idFilter });

/**
 * Surface **staff** des lots de prélèvement figés (plan
 * `documentation/comptabilite/prelevement/lot-de-prelevement-fige.md`). L'action
 * se déduit du verbe : `GET` lit, le reste écrit (`b2b_accounting:write`).
 */
@Controller("admin/accounting/collection")
@AdminSurface("b2b_accounting")
export class AdminCollectionBatchesController {
  constructor(
    private readonly queries: QueryBus,
    private readonly commands: CommandBus,
  ) {}

  /** Les lots d'une entité, les commandes et les factures libres écartées. */
  @Get("cycle")
  @AgentRead(
    "Les lots de prélèvement d'une société émettrice, les commandes et les factures libres écartées",
  )
  cycle(
    @Query(new ZodQuery(entityFilters)) filters: z.infer<typeof entityFilters>,
  ): Promise<CollectionCycleView> {
    return this.queries.execute<GetCollectionCycleQuery, CollectionCycleView>(
      new GetCollectionCycleQuery(filters.legalEntityId),
    );
  }

  /**
   * L'aperçu du mois qui court, calculé comme le lot — une lecture : rien
   * n'est écrit ni verrouillé (plan `prelevement-automatique.md`, PA4).
   */
  @Get("preview")
  @AgentRead("L'aperçu du prochain lot de prélèvement, calculé sans rien enregistrer")
  preview(
    @Query(new ZodQuery(entityFilters)) filters: z.infer<typeof entityFilters>,
  ): Promise<CollectionPreviewView> {
    return this.queries.execute<GetCollectionPreviewQuery, CollectionPreviewView>(
      new GetCollectionPreviewQuery(filters.legalEntityId),
    );
  }

  /**
   * Constitue les lots du dernier cycle clos. 409 si rien n'a bougé. Une fois
   * par intention (`Idempotency-Key`) : la même clé rend les mêmes lots.
   */
  @Post("batches")
  async constitute(
    @StaffUserId() staffUserId: string,
    @Body(new ZodBody(constituteBatchesPayloadSchema)) payload: ConstituteBatchesPayload,
    @IntentKey() intentKey: string,
  ): Promise<ConstitutedBatchesView> {
    const batchIds = await this.commands.execute<
      ConstituteCollectionBatchesCommand,
      readonly string[]
    >(
      new ConstituteCollectionBatchesCommand(
        payload.legalEntityId,
        { kind: "staff", staffId: staffUserId },
        intentKey,
        payload.periodClosesAt === undefined ? null : parsePeriodClosure(payload.periodClosesAt),
      ),
    );
    return { batchIds };
  }

  @Post("batches/:id/cancel")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent(
    "transition, sous le verrou du lot : rejouée, le lot n'est plus constitué et l'agrégat refuse (409) avant toute libération ni fait",
  )
  async cancel(@StaffUserId() staffUserId: string, @Param("id") id: string): Promise<void> {
    await this.commands.execute<CancelCollectionBatchCommand, void>(
      new CancelCollectionBatchCommand(id, staffUserId),
    );
  }

  /** Relit mandats, comptes et commandes ; 409 nommant l'écart s'il y en a un. */
  @Post("batches/:id/deposit")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent(
    "transition, sous le verrou du lot : rejouée, le lot est déjà déposé et l'agrégat refuse (409) avant tout bon prélevé ni fait",
  )
  async deposit(@StaffUserId() staffUserId: string, @Param("id") id: string): Promise<void> {
    await this.commands.execute<DepositCollectionBatchCommand, void>(
      new DepositCollectionBatchCommand(id, staffUserId),
    );
  }

  /**
   * « La banque a rejeté ce fichier » (accusé PSR1) — un lot DÉPOSÉ seulement,
   * avant son échéance, sans retour enregistré. L'attestation est exigée par
   * la forme ; le motif est validé par l'agrégat. 409 nommant le cas sinon.
   */
  @Post("batches/:id/rejected-by-bank")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent(
    "transition, sous le verrou du lot : rejouée, le lot n'est plus déposé et l'agrégat refuse (409 BatchNotDepositedError) avant toute libération ni fait",
  )
  async rejectedByBank(
    @StaffUserId() staffUserId: string,
    @Param("id") id: string,
    @Body(new ZodBody(rejectBatchByBankPayloadSchema)) payload: RejectBatchByBankPayload,
  ): Promise<void> {
    await this.commands.execute<RejectCollectionBatchByBankCommand, void>(
      new RejectCollectionBatchByBankCommand(id, payload.reason, staffUserId),
    );
  }

  /**
   * Le fichier STOCKÉ — mêmes octets à chaque téléchargement, empreinte vérifiée.
   *
   * 🔴 **Écriture comptable exigée, pas la lecture** que le verbe donnerait :
   * le fichier porte les IBAN des débiteurs en clair. Resserré le 2026-10-09
   * sur décision d'Hugo (arbitrage A16), comme l'export des mandats.
   *
   * Le téléchargement s'inscrit APRÈS le calcul (un refus n'en est pas un) :
   * il ouvre « J'ai déposé le fichier dans CENET » (2026-10-23).
   */
  @Post("batches/:id/file.xml")
  @HttpCode(HttpStatus.OK)
  @Idempotent("rend le même fichier ; chaque envoi reçu est un téléchargement, et sa trace le dit")
  @RequirePermission("b2b_accounting:write")
  @Header("Content-Type", "application/xml; charset=utf-8")
  async file(
    @StaffUserId() staffUserId: string,
    @Param("id") id: string,
    @Res({ passthrough: true }) response: Response,
  ): Promise<string> {
    const file = await this.queries.execute<ExportCollectionBatchFileQuery, CollectionBatchFile>(
      new ExportCollectionBatchFileQuery(id),
    );
    await this.commands.execute<RecordCollectionBatchDownloadCommand, void>(
      new RecordCollectionBatchDownloadCommand(id, staffUserId),
    );
    response.setHeader(
      "Content-Disposition",
      contentDispositionAttachment(sanitiseFileName(file.fileName, "prelevement.xml")),
    );
    return file.xml;
  }

  @Get("batches/:id/audit.csv")
  @Header("Content-Type", "text/csv; charset=utf-8")
  async audit(
    @Param("id") id: string,
    @Res({ passthrough: true }) response: Response,
  ): Promise<string> {
    const audit = await this.queries.execute<ExportCollectionBatchAuditQuery, CollectionBatchAudit>(
      new ExportCollectionBatchAuditQuery(id),
    );
    response.setHeader(
      "Content-Disposition",
      contentDispositionAttachment(sanitiseFileName(audit.fileName, "CONTROLE-prelevement.csv")),
    );
    return audit.csv;
  }

  /** Une commande à prélever (ou écartée) a été réglée par un autre chemin. */
  @Post("orders/:orderId/settle-otherwise")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent(
    "transition, sous le verrou de la commande : rejouée, elle n'est plus due ni écartée et l'agrégat refuse (409) avant toute écriture ni fait",
  )
  async settleOtherwise(
    @StaffUserId() staffUserId: string,
    @Param("orderId") orderId: string,
    @Body(new ZodBody(settleOrderOtherwisePayloadSchema)) payload: SettleOrderOtherwisePayload,
  ): Promise<void> {
    await this.commands.execute<SettleOrderOtherwiseCommand, void>(
      new SettleOrderOtherwiseCommand(orderId, payload.note, staffUserId),
    );
  }

  /** Une facture libre à prélever (ou écartée) a été réglée par un autre chemin. */
  @Post("invoices/:invoiceId/settle-otherwise")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent(
    "transition, sous le verrou de la facture : rejouée, elle n'est plus due ni écartée et l'agrégat refuse (409) avant toute écriture ni fait",
  )
  async settleInvoiceOtherwise(
    @StaffUserId() staffUserId: string,
    @Param("invoiceId") invoiceId: string,
    @Body(new ZodBody(settleOrderOtherwisePayloadSchema)) payload: SettleOrderOtherwisePayload,
  ): Promise<void> {
    await this.commands.execute<SettleInvoiceOtherwiseCommand, void>(
      new SettleInvoiceOtherwiseCommand(invoiceId, payload.note, staffUserId),
    );
  }
}
