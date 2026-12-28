import type { Provider, Type } from "@nestjs/common";

import { GenerateJournalExportHandler } from "./application/generate-journal-export.js";
import { GetJournalExportFileHandler } from "./application/get-journal-export-file.js";
import { GetLedgerSettingsHandler } from "./application/get-ledger-settings.js";
import { JournalBacklog } from "./application/journal-backlog.js";
import { ListBusinessLedgerAccountsHandler } from "./application/list-business-ledger-accounts.js";
import { ListJournalExportsHandler } from "./application/list-journal-exports.js";
import { OpenBusinessLedgerAccountHandler } from "./application/open-business-ledger-account.js";
import { SetLedgerSettingsHandler } from "./application/set-ledger-settings.js";
import {
  BusinessLedgerAccountRepository,
  BusinessLedgerCodes,
} from "./domain/ports/business-ledger-accounts.ports.js";
import {
  JournalExportRepository,
  JournalExportsReader,
  PurchaseLedgerAccounts,
} from "./domain/ports/journal-exports.ports.js";
import {
  LedgerSettingsReader,
  LedgerSettingsRepository,
} from "./domain/ports/ledger-settings.ports.js";
import { AdminLedgerController } from "./http/admin-ledger.controller.js";
import {
  PrismaBusinessLedgerAccountRepository,
  PrismaBusinessLedgerCodes,
} from "./infrastructure/prisma-business-ledger-accounts.js";
import {
  PrismaJournalExportRepository,
  PrismaJournalExportsReader,
  PrismaPurchaseLedgerAccounts,
} from "./infrastructure/prisma-journal-exports.js";
import {
  PrismaLedgerSettingsReader,
  PrismaLedgerSettingsRepository,
} from "./infrastructure/prisma-ledger-settings.js";

/**
 * **Le journal des ventes de la billetterie** (`plan-e5.md`, § 12.7) : ses
 * réglages par société, les comptes des sociétés acheteuses, et les fichiers
 * figés. Les pièces se lisent par `EntityLedger`, le canal d'`invoicing`.
 */
export const LEDGER_CONTROLLERS: readonly Type[] = [AdminLedgerController];

export const LEDGER_PROVIDERS: readonly Provider[] = [
  { provide: LedgerSettingsRepository, useClass: PrismaLedgerSettingsRepository },
  { provide: LedgerSettingsReader, useClass: PrismaLedgerSettingsReader },
  { provide: BusinessLedgerAccountRepository, useClass: PrismaBusinessLedgerAccountRepository },
  { provide: BusinessLedgerCodes, useClass: PrismaBusinessLedgerCodes },
  { provide: JournalExportRepository, useClass: PrismaJournalExportRepository },
  { provide: JournalExportsReader, useClass: PrismaJournalExportsReader },
  { provide: PurchaseLedgerAccounts, useClass: PrismaPurchaseLedgerAccounts },
  JournalBacklog,
  GetLedgerSettingsHandler,
  SetLedgerSettingsHandler,
  ListBusinessLedgerAccountsHandler,
  OpenBusinessLedgerAccountHandler,
  ListJournalExportsHandler,
  GenerateJournalExportHandler,
  GetJournalExportFileHandler,
];
