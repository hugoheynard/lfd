import { Injectable } from "@nestjs/common";

import { BankTransfers } from "../../../payment/channels/requests/index.js";
import { movementSubjectKey } from "../../../payment/channels/subjects/index.js";
import { PrismaService } from "../../../platform/database/prisma.service.js";
import { INVOICE_PAYMENT_SUBJECT } from "../../../invoicing/channels/body/index.js";
import {
  InvoiceSettlementFactsReader,
  type InvoiceCollectionFacts,
} from "../domain/ports/invoice-settlement-facts.reader.js";
import type {
  DebitBatchStatus,
  DebitReturnResolution,
  InvoiceDebitFact,
} from "../domain/services/invoice-settlement.js";

interface MutableFacts {
  debits: InvoiceDebitFact[];
  blocked: boolean;
  transferReceivedOn: string | null;
  creditedInFull?: boolean;
}

interface DebitRow {
  readonly invoice_id: string;
  readonly batch_id: string;
  readonly batch_status: DebitBatchStatus;
  readonly constituted_at: Date;
  readonly requested_collection_day: Date | null;
  readonly notice_collection_day: Date | null;
  readonly resolution: DebitReturnResolution | null;
  readonly returned_on: Date | null;
  readonly invoice_count: number;
}

/**
 * Les faits de prélèvement de « Mes factures », en QUATRE lectures pour toutes
 * les pièces : leurs lignes (lot, avis, retour, factures de la ligne),
 * celles dont un bon a quitté `due`, les factures libres créditées, et le jour du virement reçu qui les
 * règle. Les deux premières lisent les tables de la comptabilité
 * (`order_collection.order_id` est opaque, la jointure passe par
 * `invoice_order`) ; le jour du virement se demande au bloc `payment`, par
 * lot (`BankTransfers.allocationsOf`).
 */
@Injectable()
export class PrismaInvoiceSettlementFactsReader extends InvoiceSettlementFactsReader {
  constructor(
    private readonly prisma: PrismaService,
    private readonly bankTransfers: BankTransfers,
  ) {
    super();
  }

  async factsOf(
    invoiceIds: readonly string[],
  ): Promise<ReadonlyMap<string, InvoiceCollectionFacts>> {
    if (invoiceIds.length === 0) {
      return new Map();
    }
    const [debits, blocked, transfers, credited] = await Promise.all([
      this.debitsOf(invoiceIds),
      this.blockedOf(invoiceIds),
      this.transfersOf(invoiceIds),
      this.creditedOf(invoiceIds),
    ]);
    const facts = new Map<string, MutableFacts>();
    const entry = (id: string): MutableFacts => {
      const existing = facts.get(id) ?? { debits: [], blocked: false, transferReceivedOn: null };
      facts.set(id, existing);
      return existing;
    };
    for (const row of debits) {
      entry(row.invoice_id).debits.push(toDebit(row));
    }
    for (const id of blocked) {
      entry(id).blocked = true;
    }
    for (const { invoiceId } of credited) {
      entry(invoiceId).creditedInFull = true;
    }
    for (const id of invoiceIds) {
      const allocation = transfers.get(movementSubjectKey({ type: INVOICE_PAYMENT_SUBJECT, id }));
      if (allocation !== undefined) {
        entry(id).transferReceivedOn = allocation.receivedOn;
      }
    }
    return facts;
  }

  private debitsOf(invoiceIds: readonly string[]): Promise<readonly DebitRow[]> {
    return this.prisma.$queryRaw<readonly DebitRow[]>`
      SELECT li."invoice_id",
             b."id" AS batch_id,
             b."status"::text AS batch_status,
             b."constituted_at",
             b."requested_collection_day",
             n."collection_day" AS notice_collection_day,
             r."resolution"::text AS resolution,
             r."returned_on",
             (SELECT COUNT(*)::int
                FROM "public"."collection_batch_line_invoice" co
               WHERE co."batch_id" = li."batch_id"
                 AND co."line_rank" = li."line_rank") AS invoice_count
        FROM "public"."collection_batch_line_invoice" li
        JOIN "public"."collection_batch" b ON b."id" = li."batch_id"
        JOIN "public"."collection_batch_line" l
          ON l."batch_id" = li."batch_id" AND l."rank" = li."line_rank"
        LEFT JOIN "public"."collection_notice" n
          ON n."batch_id" = li."batch_id" AND n."line_rank" = li."line_rank"
        LEFT JOIN "public"."collection_return" r ON r."end_to_end_id" = l."end_to_end_id"
       WHERE li."invoice_id" = ANY(${[...invoiceIds]}::text[])`;
  }

  /** Les factures libres au prélèvement qu'un avoir total a annulées. */
  private creditedOf(invoiceIds: readonly string[]) {
    return this.prisma.invoiceCollection.findMany({
      where: { invoiceId: { in: [...invoiceIds] }, state: "nothing_due" },
      select: { invoiceId: true },
    });
  }

  /** Le virement reçu qui règle chaque pièce, s'il y en a un (V7). */
  private transfersOf(invoiceIds: readonly string[]) {
    return this.bankTransfers.allocationsOf(
      invoiceIds.map((id) => ({ type: INVOICE_PAYMENT_SUBJECT, id })),
    );
  }

  /**
   * Les pièces dont un bon n'est plus `due` (l'absence de ligne vaut `due`).
   * Un bon `nothing_due` n'a rien à régler : il ne bloque pas sa facture. Une
   * facture libre n'a pas de bon : c'est son propre suivi qui parle.
   */
  private async blockedOf(invoiceIds: readonly string[]): Promise<readonly string[]> {
    const rows = await this.prisma.$queryRaw<readonly { readonly invoice_id: string }[]>`
      SELECT DISTINCT io."invoice_id"
        FROM "public"."invoice_order" io
        JOIN "public"."order_collection" oc ON oc."order_id" = io."order_id"
       WHERE io."invoice_id" = ANY(${[...invoiceIds]}::text[])
         AND oc."state" <> 'due'
         AND oc."state" <> 'nothing_due'
      UNION
      SELECT ic."invoice_id"
        FROM "public"."invoice_collection" ic
       WHERE ic."invoice_id" = ANY(${[...invoiceIds]}::text[])
         AND ic."state" NOT IN ('due', 'nothing_due')`;
    return rows.map((row) => row.invoice_id);
  }
}

function toDebit(row: DebitRow): InvoiceDebitFact {
  return {
    batchId: row.batch_id,
    batchStatus: row.batch_status,
    constitutedAt: row.constituted_at,
    requestedCollectionDay: dayOf(row.requested_collection_day),
    noticeCollectionDay: dayOf(row.notice_collection_day),
    returnResolution: row.resolution,
    returnedOn: dayOf(row.returned_on),
    invoiceCountOnDebit: row.invoice_count,
  };
}

function dayOf(column: Date | null): string | null {
  return column === null ? null : column.toISOString().slice(0, 10);
}
