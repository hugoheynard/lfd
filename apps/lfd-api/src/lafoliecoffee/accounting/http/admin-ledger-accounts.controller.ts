import {
  assignLedgerAccountsPayloadSchema,
  type AssignLedgerAccountsPayload,
  type LedgerAccountsView,
} from "@lfd/backoffice-contracts";
import { contentDispositionAttachment } from "@lfd/storage";
import { Body, Controller, Get, HttpCode, HttpStatus, Post, Res } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";
import type { Response } from "express";

import { AdminSurface } from "../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../platform/auth/staff.decorator.js";
import { IntentKey } from "../../../platform/shared/http/intent-key.decorator.js";
import { ZodBody } from "../../../platform/shared/http/zod-body.pipe.js";
import { AssignLedgerAccountsCommand } from "../application/commands/assign-ledger-accounts.command.js";
import { ListLedgerAccountsQuery } from "../application/queries/list-ledger-accounts.query.js";
import { ledgerAccountsCsv } from "../domain/services/ledger-accounts-csv.js";
import { AgentRead } from "../../../platform/agent-reads/agent-read.decorator.js";

/** Surface **staff** des codes comptables des clients, dans l'espace Finance. */
@Controller("admin/accounting/ledger-accounts")
@AdminSurface("company_finance")
export class AdminLedgerAccountsController {
  constructor(
    private readonly queries: QueryBus,
    private readonly commands: CommandBus,
  ) {}

  @Get()
  @AgentRead("Les codes comptables des clients")
  list(): Promise<LedgerAccountsView> {
    return this.queries.execute<ListLedgerAccountsQuery, LedgerAccountsView>(
      new ListLedgerAccountsQuery(),
    );
  }

  /** La correspondance des codes figés, pour le cabinet. */
  @Get("export")
  async export(@Res({ passthrough: true }) response: Response): Promise<string> {
    const { assigned } = await this.list();
    // Posés au fichier rendu seulement : un refus reste du JSON lisible.
    response.setHeader("Content-Type", "text/csv; charset=utf-8");
    response.setHeader("Content-Disposition", contentDispositionAttachment("codes-comptables.csv"));
    return ledgerAccountsCsv(assigned);
  }

  /** Fige ces codes, tous ou aucun. `409` nommé pour un code pris ou un client déjà pourvu. */
  @Post()
  @HttpCode(HttpStatus.NO_CONTENT)
  async assign(
    @Body(new ZodBody(assignLedgerAccountsPayloadSchema)) payload: AssignLedgerAccountsPayload,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<void> {
    await this.commands.execute<AssignLedgerAccountsCommand, void>(
      new AssignLedgerAccountsCommand(payload.accounts, staffUserId, intentKey),
    );
  }
}
