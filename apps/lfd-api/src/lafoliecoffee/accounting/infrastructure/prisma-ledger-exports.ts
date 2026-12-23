import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import { currentTransaction } from "../../../platform/database/transaction.store.js";
import { TechnicalError } from "../../../platform/shared/errors/app-error.js";
import type { LedgerExport } from "../domain/entities/ledger-export.js";
import {
  LedgerExportRepository,
  LedgerExportsReader,
  type LedgerExportRecord,
} from "../domain/ports/ledger-exports.js";

/** Un seul verrou : la suite des références est commune à toutes les sociétés. */
const LOCK_KEY = "accounting.ledger_export";

/** Demandé hors transaction : relâché aussitôt, il ne protégerait rien. */
export class LedgerExportOutsideTransactionError extends TechnicalError {
  constructor() {
    super(
      "accounting.ledger_export.lock_outside_transaction",
      "Le verrou des exports comptables se prend sous une transaction ouverte : appeler ce port sous UnitOfWork.run.",
    );
  }
}

@Injectable()
export class PrismaLedgerExportsReader extends LedgerExportsReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async exportedInvoiceIds(): Promise<ReadonlySet<string>> {
    const rows = await this.prisma.ledgerExportPiece.findMany({ select: { invoiceId: true } });
    return new Set(rows.map((row) => row.invoiceId));
  }

  async startedEntityIds(): Promise<ReadonlySet<string>> {
    const rows = await this.prisma.ledgerExport.groupBy({ by: ["legalEntityId"] });
    return new Set(rows.map((row) => row.legalEntityId));
  }

  all(): Promise<readonly LedgerExportRecord[]> {
    return this.prisma.ledgerExport.findMany({
      omit: { csv: true },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    });
  }

  fileOf(exportId: string): Promise<{ readonly fileName: string; readonly csv: string } | null> {
    return this.prisma.ledgerExport.findUnique({
      where: { id: exportId },
      select: { fileName: true, csv: true },
    });
  }
}

/**
 * Les clés primaires de `ledger_export_piece` et de `ledger_export_retail_entry`
 * refusent une pièce ou une vente déjà partie, verrou ou pas.
 */
@Injectable()
export class PrismaLedgerExportRepository extends LedgerExportRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async lock(): Promise<void> {
    if (currentTransaction() === undefined) {
      throw new LedgerExportOutsideTransactionError();
    }
    await this.prisma.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${LOCK_KEY}, 0))`;
  }

  /** Compter suffit : un fichier ne s'efface pas, et le verrou est tenu. */
  async nextRank(year: number): Promise<number> {
    const count = await this.prisma.ledgerExport.count({
      where: { reference: { startsWith: `VE3-${String(year)}-` } },
    });
    return count + 1;
  }

  async save(ledgerExport: LedgerExport): Promise<void> {
    const { pieces, retailEntries, ...state } = ledgerExport.toState();
    await this.prisma.ledgerExport.create({ data: state });
    await this.prisma.ledgerExportPiece.createMany({
      data: pieces.map((piece) => ({
        invoiceId: piece.invoiceId,
        invoiceNumber: piece.number,
        exportId: state.id,
      })),
    });
    await this.prisma.ledgerExportRetailEntry.createMany({
      data: retailEntries.map(({ entryId }) => ({ entryId, exportId: state.id })),
    });
  }
}
