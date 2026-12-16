import {
  statementPayerSchema,
  statementPeriodSchema,
  type CycleStatementView,
  type StatementCyclesView,
} from "@lfd/backoffice-contracts";
import { Controller, Get, Header, Param, Query, Res } from "@nestjs/common";
import { QueryBus } from "@nestjs/cqrs";
import { z } from "zod";
import { contentDispositionAttachment, sanitiseFileName } from "@lfd/storage";
import type { Response } from "express";

import {
  AdminSurface,
  RequireAnyPermission,
} from "../../../platform/auth/admin-surface.decorator.js";
import { ZodQuery } from "../../../platform/shared/http/zod-body.pipe.js";
import type { CycleStatementFile } from "../application/queries/export-cycle-statement.handler.js";
import {
  ExportCycleStatementQuery,
  GetCycleStatementQuery,
  ListStatementCyclesQuery,
} from "../application/queries/cycle-statement-queries.js";
import { AgentRead } from "../../../platform/agent-reads/agent-read.decorator.js";

/**
 * `?periodClosesAt=<ISO>`, facultatif : absent, c'est la période en cours. La
 * période suit le mode du payeur (M4a).
 */
const periodFilters = z.strictObject({ periodClosesAt: statementPeriodSchema.optional() });

/** `?companyId=<payeur>`, facultatif : absent, le calendrier de l'entité (M4a). */
const payerFilters = z.strictObject({ companyId: statementPayerSchema.optional() });

/**
 * Surface **staff** du relevé de cycle (plan `agregation-des-commandes`, A1).
 *
 * La lecture s'ouvre à `b2b_accounting:read` **ou** `b2b_companies:read` : le
 * relevé s'affiche dans la fiche client, que lisent aussi le support et le
 * commercial — sans qu'on leur donne pour autant l'espace comptable (§2 du
 * plan). L'**export**, lui, reste à la comptabilité seule : c'est un fichier
 * qui sort de l'écran.
 */
@Controller("admin/accounting/statements")
@AdminSurface("b2b_accounting")
export class AdminCycleStatementsController {
  constructor(private readonly queries: QueryBus) {}

  /**
   * Les périodes proposées au sélecteur, la plus récente d'abord — celles du
   * payeur `?companyId=`, sinon celles du calendrier de l'entité (M4a).
   */
  @Get("cycles")
  @AgentRead(
    "Les périodes de relevé d'un client ou d'une société émettrice, la plus récente d'abord",
  )
  @RequireAnyPermission("b2b_accounting:read", "b2b_companies:read")
  async cycles(
    @Query(new ZodQuery(payerFilters)) { companyId }: z.infer<typeof payerFilters>,
  ): Promise<StatementCyclesView> {
    return this.queries.execute<ListStatementCyclesQuery, StatementCyclesView>(
      new ListStatementCyclesQuery(companyId ?? null),
    );
  }

  /**
   * Le relevé **provisoire** d'une société pour un cycle. `404` si la société
   * n'existe pas, `400` pour une clôture mal formée, qui n'en est pas une, ou une période pas encore commencée ;
   * `409` si plusieurs entités sont en service.
   */
  @Get("companies/:companyId")
  @AgentRead("Le relevé provisoire des commandes d'un client pour une période")
  @RequireAnyPermission("b2b_accounting:read", "b2b_companies:read")
  async statement(
    @Param("companyId") companyId: string,
    @Query(new ZodQuery(periodFilters)) { periodClosesAt }: z.infer<typeof periodFilters>,
  ): Promise<CycleStatementView> {
    return this.queries.execute<GetCycleStatementQuery, CycleStatementView>(
      new GetCycleStatementQuery(companyId, periodClosesAt),
    );
  }

  /** Le même relevé en CSV, une ligne par commande. Le nom porte « PROVISOIRE ». */
  @Get("companies/:companyId/export.csv")
  @Header("Content-Type", "text/csv; charset=utf-8")
  async export(
    @Param("companyId") companyId: string,
    @Query(new ZodQuery(periodFilters)) { periodClosesAt }: z.infer<typeof periodFilters>,
    @Res({ passthrough: true }) response: Response,
  ): Promise<string> {
    const file = await this.queries.execute<ExportCycleStatementQuery, CycleStatementFile>(
      new ExportCycleStatementQuery(companyId, periodClosesAt),
    );
    response.setHeader(
      "Content-Disposition",
      contentDispositionAttachment(sanitiseFileName(file.fileName, "RELEVE-PROVISOIRE.csv")),
    );
    return file.csv;
  }
}
