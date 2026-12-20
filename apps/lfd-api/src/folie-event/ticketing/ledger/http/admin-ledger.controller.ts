import type {
  FolieEventBusinessLedgerAccountView,
  FolieEventLedgerEntityView,
  FolieEventLedgerExportCreatedView,
  FolieEventLedgerSettingsView,
} from "../application/ledger.views.js";
import { contentDispositionAttachment, sanitiseFileName } from "@lfd/storage";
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
  Res,
} from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";
import type { Response } from "express";

import { AgentRead } from "../../../../platform/agent-reads/agent-read.decorator.js";
import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../../platform/auth/staff.decorator.js";
import { Idempotent } from "../../../../platform/shared/http/idempotent.decorator.js";
import { IntentKey } from "../../../../platform/shared/http/intent-key.decorator.js";
import { ZodBody, ZodQuery } from "../../../../platform/shared/http/zod-body.pipe.js";
import { GenerateJournalExportCommand } from "../application/generate-journal-export.js";
import {
  GetJournalExportFileQuery,
  type JournalFile,
} from "../application/get-journal-export-file.js";
import { GetLedgerSettingsQuery } from "../application/get-ledger-settings.js";
import { ListBusinessLedgerAccountsQuery } from "../application/list-business-ledger-accounts.js";
import { ListJournalExportsQuery } from "../application/list-journal-exports.js";
import { OpenBusinessLedgerAccountCommand } from "../application/open-business-ledger-account.js";
import { SetLedgerSettingsCommand } from "../application/set-ledger-settings.js";
import {
  businessAccountsQuerySchema,
  generateJournalExportSchema,
  openBusinessAccountSchema,
  setLedgerSettingsSchema,
  type BusinessAccountsFilters,
  type GenerateJournalExportBody,
  type OpenBusinessAccountBody,
  type SetLedgerSettingsBody,
} from "./ledger-payloads.js";

/**
 * **Le journal des ventes de la billetterie** (`plan-e5.md`, § 12.7), sous
 * `/folie-event/admin/ledger` et le droit `folie_event_fiscal` : lire demande
 * `read`, poser ou générer `write`. Une société hors du mur répond 404.
 */
@Controller("admin/ledger")
@AdminSurface("folie_event_fiscal")
export class AdminLedgerController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  @Get("settings/:legalEntityId")
  @AgentRead(
    "Les réglages du journal des ventes de Folie Event d'une société : code du journal, comptes clients, comptes de vente et de TVA par taux",
  )
  settings(
    @Param("legalEntityId") legalEntityId: string,
    @StaffUserId() staffUserId: string,
  ): Promise<FolieEventLedgerSettingsView> {
    return this.queries.execute<GetLedgerSettingsQuery, FolieEventLedgerSettingsView>(
      new GetLedgerSettingsQuery(legalEntityId, staffUserId),
    );
  }

  @Put("settings/:legalEntityId")
  @Idempotent("par nature : rejouée à l'identique, elle réécrit les mêmes réglages")
  @HttpCode(HttpStatus.NO_CONTENT)
  async setSettings(
    @Param("legalEntityId") legalEntityId: string,
    @Body(new ZodBody(setLedgerSettingsSchema)) body: SetLedgerSettingsBody,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<SetLedgerSettingsCommand, void>(
      new SetLedgerSettingsCommand(legalEntityId, body, staffUserId),
    );
  }

  @Get("business-accounts")
  @AgentRead(
    "Les sociétés facturées par Folie Event pour une société émettrice, par SIREN, et leur compte au journal s'il y en a un",
  )
  businessAccounts(
    @Query(new ZodQuery(businessAccountsQuerySchema)) filters: BusinessAccountsFilters,
    @StaffUserId() staffUserId: string,
  ): Promise<readonly FolieEventBusinessLedgerAccountView[]> {
    return this.queries.execute<
      ListBusinessLedgerAccountsQuery,
      readonly FolieEventBusinessLedgerAccountView[]
    >(new ListBusinessLedgerAccountsQuery(filters.legalEntityId, staffUserId));
  }

  @Put("business-accounts/:legalEntityId/:siren")
  @Idempotent("par nature : le même code redemandé ne change rien, un autre est refusé")
  @HttpCode(HttpStatus.NO_CONTENT)
  async openBusinessAccount(
    @Param("legalEntityId") legalEntityId: string,
    @Param("siren") siren: string,
    @Body(new ZodBody(openBusinessAccountSchema)) body: OpenBusinessAccountBody,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<OpenBusinessLedgerAccountCommand, void>(
      new OpenBusinessLedgerAccountCommand(legalEntityId, siren, body.code, staffUserId),
    );
  }

  @Get("exports")
  @AgentRead(
    "Le journal des ventes de Folie Event par société : pièces prêtes et leur compte, pièces retenues et pourquoi, fichiers générés",
  )
  exports(@StaffUserId() staffUserId: string): Promise<readonly FolieEventLedgerEntityView[]> {
    return this.queries.execute<ListJournalExportsQuery, readonly FolieEventLedgerEntityView[]>(
      new ListJournalExportsQuery(staffUserId),
    );
  }

  /** Génère le fichier des pièces jamais parties ; `409` nommé s'il n'y en a pas. */
  @Post("exports")
  async generate(
    @Body(new ZodBody(generateJournalExportSchema)) body: GenerateJournalExportBody,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<FolieEventLedgerExportCreatedView> {
    const id = await this.commands.execute<GenerateJournalExportCommand, string>(
      new GenerateJournalExportCommand(body.legalEntityId, staffUserId, intentKey),
    );
    return { id };
  }

  /** Le fichier gardé, à l'identique à chaque téléchargement. */
  @Get("exports/:exportId/file")
  async file(
    @Param("exportId") exportId: string,
    @StaffUserId() staffUserId: string,
    @Res({ passthrough: true }) response: Response,
  ): Promise<string> {
    const file = await this.queries.execute<GetJournalExportFileQuery, JournalFile>(
      new GetJournalExportFileQuery(exportId, staffUserId),
    );
    // Posés au fichier rendu seulement : un refus reste du JSON lisible.
    response.setHeader("Content-Type", "text/csv; charset=utf-8");
    response.setHeader(
      "Content-Disposition",
      contentDispositionAttachment(sanitiseFileName(file.fileName, "folie-event-journal.csv")),
    );
    return file.csv;
  }
}
