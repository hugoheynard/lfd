import type { Provider, Type } from "@nestjs/common";

import { ExportFiscalSalesHandler } from "./application/export-fiscal-sales.js";
import { FiscalSalesReader } from "./domain/ports/fiscal-sales.reader.js";
import { AdminFiscalExportController } from "./http/admin-fiscal-export.controller.js";
import { PrismaFiscalSalesReader } from "./infrastructure/prisma-fiscal-sales.reader.js";

/** **L'export fiscal** (`plan-e5.md`, § 6.5) : une lecture, rangée à part. */
export const FISCAL_EXPORT_CONTROLLERS: readonly Type[] = [AdminFiscalExportController];

export const FISCAL_EXPORT_PROVIDERS: readonly Provider[] = [
  { provide: FiscalSalesReader, useClass: PrismaFiscalSalesReader },
  ExportFiscalSalesHandler,
];
