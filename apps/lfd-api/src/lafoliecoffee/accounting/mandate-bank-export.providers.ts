import type { Provider } from "@nestjs/common";

import { MandateBankExportNumbering } from "./domain/ports/bank-export-numbering.js";
import { PrismaMandateBankExportNumbering } from "./infrastructure/prisma-bank-export-numbering.js";
import { AbandonMandateBankExportHandler } from "./application/commands/abandon-mandate-bank-export.handler.js";
import { ExportMandatesForBankHandler } from "./application/commands/export-mandates-for-bank.handler.js";
import { MarkMandateBankExportImportedHandler } from "./application/commands/mark-mandate-bank-export-imported.handler.js";
import { RejectMandateAtBankHandler } from "./application/commands/reject-mandate-at-bank.handler.js";
import { ReportMandateKnownToBankHandler } from "./application/commands/report-mandate-known-to-bank.handler.js";
import { RecordMandateBankExportDownloadHandler } from "./application/commands/record-mandate-bank-export-download.handler.js";
import { ExportMandateBankFileHandler } from "./application/queries/export-mandate-bank-file.handler.js";
import { GetMandateBankExportsHandler } from "./application/queries/get-mandate-bank-exports.handler.js";
import { MandateBankExportRepository } from "./domain/ports/mandate-bank-export.repository.js";
import {
  KnownMandateAccountsReader,
  MandateBankExportsReader,
  MandateBankLinesReader,
} from "./domain/ports/mandate-bank-exports.reader.js";
import { PrismaMandateBankExportRepository } from "./infrastructure/prisma-mandate-bank-export.repository.js";
import {
  PrismaKnownMandateAccountsReader,
  PrismaMandateBankExportsReader,
  PrismaMandateBankLinesReader,
} from "./infrastructure/prisma-mandate-bank-exports.reader.js";

/**
 * Les providers du lot M1 (plan `export-des-mandats-pour-la-banque.md`) :
 * l'export des mandats pour la banque. À part du module, qui dépasse déjà la
 * taille d'un fichier. Le lecteur des mandats descellés
 * (`MandatesForBankExportReader`) n'est pas ici : `payments` l'implémente, et
 * `appBootstrap/wiring/lafoliecoffee/debtor-mandate.module.ts` le relie.
 */
export const MANDATE_BANK_EXPORT_PROVIDERS: readonly Provider[] = [
  { provide: MandateBankExportNumbering, useClass: PrismaMandateBankExportNumbering },
  { provide: MandateBankExportRepository, useClass: PrismaMandateBankExportRepository },
  { provide: KnownMandateAccountsReader, useClass: PrismaKnownMandateAccountsReader },
  { provide: MandateBankExportsReader, useClass: PrismaMandateBankExportsReader },
  { provide: MandateBankLinesReader, useClass: PrismaMandateBankLinesReader },
  ExportMandatesForBankHandler,
  MarkMandateBankExportImportedHandler,
  AbandonMandateBankExportHandler,
  RecordMandateBankExportDownloadHandler,
  ReportMandateKnownToBankHandler,
  RejectMandateAtBankHandler,
  ExportMandateBankFileHandler,
  GetMandateBankExportsHandler,
];
