import type { Provider } from "@nestjs/common";

import { GenerateLedgerExportHandler } from "./application/commands/generate-ledger-export.handler.js";
import { LedgerPending } from "./application/ledger-pending.service.js";
import { ExportMonthlyLedgerHandler } from "./application/queries/export-monthly-ledger.handler.js";
import { GetLedgerExportFileHandler } from "./application/queries/get-ledger-export-file.handler.js";
import { ListLedgerExportsHandler } from "./application/queries/list-ledger-exports.handler.js";
import { InvoiceCardAccountsReader } from "./domain/ports/invoice-card-accounts.reader.js";
import { LedgerExportRepository, LedgerExportsReader } from "./domain/ports/ledger-exports.js";
import { PaymentInvoiceCardAccountsReader } from "./infrastructure/payment-invoice-card-accounts.reader.js";
import {
  PrismaLedgerExportRepository,
  PrismaLedgerExportsReader,
} from "./infrastructure/prisma-ledger-exports.js";

/** L'export comptable (journal VE3), à part du module, qui dépasse déjà la taille d'un fichier. */
export const LEDGER_EXPORT_PROVIDERS: readonly Provider[] = [
  { provide: LedgerExportsReader, useClass: PrismaLedgerExportsReader },
  { provide: LedgerExportRepository, useClass: PrismaLedgerExportRepository },
  { provide: InvoiceCardAccountsReader, useClass: PaymentInvoiceCardAccountsReader },
  LedgerPending,
  GenerateLedgerExportHandler,
  ListLedgerExportsHandler,
  GetLedgerExportFileHandler,
  ExportMonthlyLedgerHandler,
];
