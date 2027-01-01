import { Injectable } from "@nestjs/common";

import { Prisma } from "../../../platform/database/client/client.js";
import { PrismaService } from "../../../platform/database/prisma.service.js";
import { currentTransaction } from "../../../platform/database/transaction.store.js";
import { TechnicalError } from "../../../platform/shared/errors/app-error.js";
import { InvoiceCollection } from "../domain/entities/invoice-collection.js";
import { InvoiceCollectionRepository } from "../domain/ports/invoice-collection.repository.js";

export class InvoiceCollectionLockOutsideTransactionError extends TechnicalError {
  constructor() {
    super(
      "accounting.invoice_collection_lock.outside_transaction",
      "Le verrou des factures au prélèvement exige une transaction ouverte : appeler ce port sous UnitOfWork.run.",
    );
  }
}

/**
 * Adaptateur de l'encaissement des factures libres. Les lignes se verrouillent
 * dans l'ordre binaire de leur identifiant (`COLLATE "C"`), comme
 * `PrismaOrderRowsLock` : deux gestes sur plusieurs factures ne s'attendent
 * jamais l'un l'autre. L'état est relu APRÈS le verrou.
 */
@Injectable()
export class PrismaInvoiceCollectionRepository extends InvoiceCollectionRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async lockAll(invoiceIds: readonly string[]): Promise<readonly InvoiceCollection[]> {
    return invoiceIds.length === 0
      ? []
      : this.lockWhere(Prisma.sql`"invoice_id" = ANY(${[...invoiceIds]}::text[])`);
  }

  lockOpen(): Promise<readonly InvoiceCollection[]> {
    return this.lockWhere(Prisma.sql`"state" IN ('due', 'excluded')`);
  }

  lockBatch(batchId: string): Promise<readonly InvoiceCollection[]> {
    return this.lockWhere(Prisma.sql`"batch_id" = ${batchId}`);
  }

  lockLine(batchId: string, rank: number): Promise<readonly InvoiceCollection[]> {
    return this.lockWhere(Prisma.sql`"batch_id" = ${batchId} AND "line_rank" = ${rank}`);
  }

  /** Une seule requête, comme les états par commande ; le numéro et l'émission ne se réécrivent pas. */
  async saveAll(collections: readonly InvoiceCollection[]): Promise<void> {
    if (collections.length === 0) {
      return;
    }
    const rows = collections.map((collection) => collection.toPersistence());
    await this.prisma.$executeRaw`
      INSERT INTO "public"."invoice_collection" ("invoice_id", "invoice_number", "issued_at",
        "state", "batch_id", "line_rank", "exclusion_reason", "amount_cents", "settled_note",
        "settled_by_staff_id", "bank_transfer_id", "updated_at")
      SELECT d."invoiceId", d."invoiceNumber", d."issuedAt",
             d."state"::"public"."InvoiceCollectionState", d."batchId", d."lineRank",
             d."exclusionReason"::"public"."CollectionExclusionReason", d."amountCents",
             d."settledNote", d."settledByStaffId", d."bankTransferId", d."updatedAt"
      FROM jsonb_to_recordset(${JSON.stringify(rows)}::jsonb) AS d(
        "invoiceId" text, "invoiceNumber" text, "issuedAt" timestamptz, "state" text,
        "batchId" text, "lineRank" int, "exclusionReason" text, "amountCents" int,
        "settledNote" text, "settledByStaffId" text, "bankTransferId" text,
        "updatedAt" timestamptz)
      ON CONFLICT ("invoice_id") DO UPDATE
      SET "state" = EXCLUDED."state", "batch_id" = EXCLUDED."batch_id",
          "line_rank" = EXCLUDED."line_rank", "exclusion_reason" = EXCLUDED."exclusion_reason",
          "amount_cents" = EXCLUDED."amount_cents", "settled_note" = EXCLUDED."settled_note",
          "settled_by_staff_id" = EXCLUDED."settled_by_staff_id",
          "bank_transfer_id" = EXCLUDED."bank_transfer_id", "updated_at" = EXCLUDED."updated_at"`;
  }

  private async lockWhere(condition: Prisma.Sql): Promise<readonly InvoiceCollection[]> {
    if (currentTransaction() === undefined) {
      throw new InvoiceCollectionLockOutsideTransactionError();
    }
    // Un geste passé pendant l'attente peut avoir fait sortir une ligne :
    // Postgres rejuge la condition sur la ligne verrouillée, et l'écarte.
    const locked = await this.prisma.$queryRaw<readonly { readonly invoice_id: string }[]>`
      SELECT "invoice_id" FROM "public"."invoice_collection"
       WHERE ${condition}
       ORDER BY "invoice_id" COLLATE "C"
         FOR UPDATE`;
    const rows = await this.prisma.invoiceCollection.findMany({
      where: { invoiceId: { in: locked.map((row) => row.invoice_id) } },
      orderBy: { invoiceId: "asc" },
    });
    return rows.map((row) => InvoiceCollection.rehydrate(row));
  }
}
