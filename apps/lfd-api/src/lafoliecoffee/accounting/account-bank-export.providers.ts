import type { Provider } from "@nestjs/common";

import { AccountBankExportNumbering } from "./domain/ports/bank-export-numbering.js";
import { BankExportPreparationLock } from "./domain/ports/bank-export-preparation-lock.js";
import { PrismaBankExportPreparationLock } from "./infrastructure/prisma-bank-export-preparation-lock.js";
import { PrismaAccountBankExportNumbering } from "./infrastructure/prisma-bank-export-numbering.js";
import { AbandonAccountBankExportHandler } from "./application/commands/abandon-account-bank-export.handler.js";
import { DeclareBankAccountKnownHandler } from "./application/commands/declare-bank-account-known.handler.js";
import { ExportAccountsForBankHandler } from "./application/commands/export-accounts-for-bank.handler.js";
import { MarkAccountBankExportImportedHandler } from "./application/commands/mark-account-bank-export-imported.handler.js";
import { RejectBankAccountHandler } from "./application/commands/reject-bank-account.handler.js";
import { ReportBankAccountKnownHandler } from "./application/commands/report-bank-account-known.handler.js";
import { RecordAccountBankExportDownloadHandler } from "./application/commands/record-account-bank-export-download.handler.js";
import { ExportAccountBankFileHandler } from "./application/queries/export-account-bank-file.handler.js";
import { GetAccountBankExportsHandler } from "./application/queries/get-account-bank-exports.handler.js";
import {
  AccountBankExportRepository,
  KnownBankAccountRepository,
} from "./domain/ports/account-bank-export.repository.js";
import {
  AccountBankExportsReader,
  KnownAccountFingerprintsReader,
  KnownAccountStampsReader,
} from "./domain/ports/account-bank-exports.reader.js";
import { AdminAccountBankExportsController } from "./http/admin-account-bank-exports.controller.js";
import {
  PrismaAccountBankExportRepository,
  PrismaKnownBankAccountRepository,
} from "./infrastructure/prisma-account-bank-export.repository.js";
import {
  PrismaAccountBankExportsReader,
  PrismaKnownAccountFingerprintsReader,
} from "./infrastructure/prisma-account-bank-exports.reader.js";
import { PrismaKnownAccountStampsReader } from "./infrastructure/prisma-known-account-stamps.reader.js";

/**
 * L'export des comptes destinataires pour la banque (doc
 * `prerequis-export-ribs.md`). À part du module, qui dépasse déjà la taille
 * d'un fichier. Le lecteur des comptes descellés (`AccountsForBankExportReader`)
 * n'est pas ici : `payments` l'implémente, et
 * `appBootstrap/wiring/lafoliecoffee/debtor-mandate.module.ts` le relie.
 */
export const ACCOUNT_BANK_EXPORT_PROVIDERS: readonly Provider[] = [
  { provide: AccountBankExportNumbering, useClass: PrismaAccountBankExportNumbering },
  // Partagé avec la préparation des mandats : les deux tableaux vont au même module.
  { provide: BankExportPreparationLock, useClass: PrismaBankExportPreparationLock },
  { provide: AccountBankExportRepository, useClass: PrismaAccountBankExportRepository },
  { provide: KnownBankAccountRepository, useClass: PrismaKnownBankAccountRepository },
  { provide: KnownAccountFingerprintsReader, useClass: PrismaKnownAccountFingerprintsReader },
  { provide: KnownAccountStampsReader, useClass: PrismaKnownAccountStampsReader },
  { provide: AccountBankExportsReader, useClass: PrismaAccountBankExportsReader },
  ExportAccountsForBankHandler,
  MarkAccountBankExportImportedHandler,
  AbandonAccountBankExportHandler,
  RecordAccountBankExportDownloadHandler,
  DeclareBankAccountKnownHandler,
  ReportBankAccountKnownHandler,
  RejectBankAccountHandler,
  ExportAccountBankFileHandler,
  GetAccountBankExportsHandler,
];

export const ACCOUNT_BANK_EXPORT_CONTROLLERS = [AdminAccountBankExportsController];
