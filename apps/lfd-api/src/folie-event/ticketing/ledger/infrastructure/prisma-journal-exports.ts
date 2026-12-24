import { Injectable } from "@nestjs/common";

import { isUniqueViolation } from "../../../../platform/database/json-columns.js";
import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { currentTransaction } from "../../../../platform/database/transaction.store.js";
import { TechnicalError } from "../../../../platform/shared/errors/app-error.js";
import type { JournalExport } from "../domain/journal-export.js";
import { LedgerPieceAlreadyExportedError } from "../domain/ledger-errors.js";
import {
  JournalExportRepository,
  JournalExportsReader,
  PurchaseLedgerAccounts,
  type JournalExportFile,
  type JournalExportRecord,
} from "../domain/ports/journal-exports.ports.js";

/** Un verrou par société : la suite des rangs et le reste à exporter sont les siens. */
const LOCK_PREFIX = "folie_event_ledger:";

/** Demandé hors transaction : relâché aussitôt, il ne protégerait rien. */
export class JournalLockOutsideTransactionError extends TechnicalError {
  constructor() {
    super(
      "folie_event.ledger.lock_outside_transaction",
      "Le verrou du journal de Folie Events se prend sous une transaction ouverte : appeler ce port sous UnitOfWork.run.",
    );
  }
}

@Injectable()
export class PrismaJournalExportRepository extends JournalExportRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async lock(legalEntityId: string): Promise<void> {
    if (currentTransaction() === undefined) {
      throw new JournalLockOutsideTransactionError();
    }
    const key = `${LOCK_PREFIX}${legalEntityId}`;
    await this.prisma.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`;
  }

  /** Compter suffit : un fichier ne s'efface pas, et le verrou de la société est tenu. */
  async nextRank(legalEntityId: string, year: number): Promise<number> {
    const count = await this.prisma.folieEventLedgerExport.count({
      where: { legalEntityId, reference: { contains: `-${String(year)}-` } },
    });
    return count + 1;
  }

  async save(journalExport: JournalExport): Promise<void> {
    const { pieces, purchaseAccounts, ...state } = journalExport.toState();
    try {
      await this.prisma.folieEventLedgerExport.create({
        data: { ...state, pieceCount: pieces.length },
      });
      await this.prisma.folieEventLedgerExportPiece.createMany({
        data: pieces.map((piece) => ({
          invoiceId: piece.invoiceId,
          invoiceNumber: piece.number,
          exportId: state.id,
        })),
      });
      await this.prisma.folieEventPurchaseLedgerAccount.createMany({
        data: purchaseAccounts.map(({ purchaseId, account }) => ({
          purchaseId,
          account,
          legalEntityId: state.legalEntityId,
          exportId: state.id,
        })),
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new LedgerPieceAlreadyExportedError();
      }
      throw error;
    }
  }
}

@Injectable()
export class PrismaJournalExportsReader extends JournalExportsReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async exportedAmong(invoiceIds: readonly string[]): Promise<ReadonlySet<string>> {
    if (invoiceIds.length === 0) {
      return new Set();
    }
    const rows = await this.prisma.folieEventLedgerExportPiece.findMany({
      where: { invoiceId: { in: [...invoiceIds] } },
      select: { invoiceId: true },
    });
    return new Set(rows.map((row) => row.invoiceId));
  }

  list(legalEntityIds: readonly string[]): Promise<readonly JournalExportRecord[]> {
    return this.prisma.folieEventLedgerExport.findMany({
      where: { legalEntityId: { in: [...legalEntityIds] } },
      omit: { csv: true },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    });
  }

  fileOf(exportId: string): Promise<JournalExportFile | null> {
    return this.prisma.folieEventLedgerExport.findUnique({
      where: { id: exportId },
      select: { legalEntityId: true, fileName: true, csv: true },
    });
  }
}

@Injectable()
export class PrismaPurchaseLedgerAccounts extends PurchaseLedgerAccounts {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async of(purchaseIds: readonly string[]): Promise<ReadonlyMap<string, string>> {
    if (purchaseIds.length === 0) {
      return new Map();
    }
    const rows = await this.prisma.folieEventPurchaseLedgerAccount.findMany({
      where: { purchaseId: { in: [...purchaseIds] } },
      select: { purchaseId: true, account: true },
    });
    return new Map(rows.map((row) => [row.purchaseId, row.account]));
  }
}
