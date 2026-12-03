import type { ChorusDepositStatusView } from "@lfd/contracts";

import type { InvoiceHeaders } from "../../../invoicing/channels/readings/invoice-headers.js";
import type { InvoiceHeader } from "../../../invoicing/channels/readings/invoice-record.js";
import type { PrismaService } from "../../../platform/database/prisma.service.js";
import { CREDIT_NOTE } from "../../../invoicing/invoice/domain/entities/invoice.types.js";
import { chorusStatusViewOf } from "../domain/services/chorus-status-view.js";
import { chorusStandingOfRows } from "./chorus-deposit-rows.js";
import { invoiceHeaderLookup } from "./invoice-header-lookup.js";
import { invoicePayerOf } from "./invoice-payer-name.js";

/** Une facture émise d'une clôture : sa tête, son journal Chorus, le nombre de ses bons. */
export interface MonthlyIssuedInvoice {
  readonly header: InvoiceHeader;
  readonly chorusDeposits: readonly {
    readonly kind: string;
    readonly occurredOn: Date;
    readonly reason: string | null;
  }[];
  readonly orderCount: number;
}

/**
 * Les factures émises d'une clôture : la tête au canal de la facture, le
 * journal Chorus et le compte des bons dans les tables de la comptabilité —
 * trois requêtes, quel que soit le nombre de pièces.
 */
export async function monthlyIssuedInvoices(
  prisma: PrismaService,
  headers: InvoiceHeaders,
  invoiceIds: readonly string[],
): Promise<(invoiceId: string) => MonthlyIssuedInvoice> {
  const headerOf = await invoiceHeaderLookup(headers, invoiceIds);
  const deposits =
    invoiceIds.length === 0
      ? []
      : await prisma.invoiceChorusDeposit.findMany({
          where: { invoiceId: { in: [...invoiceIds] } },
          select: { invoiceId: true, kind: true, occurredOn: true, reason: true },
        });
  const counts =
    invoiceIds.length === 0
      ? []
      : await prisma.invoiceOrder.groupBy({
          by: ["invoiceId"],
          where: { invoiceId: { in: [...invoiceIds] } },
          _count: { _all: true },
        });
  const countOf = new Map(counts.map((row) => [row.invoiceId, row._count._all]));
  return (invoiceId) => ({
    header: headerOf(invoiceId),
    chorusDeposits: deposits.filter((deposit) => deposit.invoiceId === invoiceId),
    orderCount: countOf.get(invoiceId) ?? 0,
  });
}

/** `AAAA-MM-JJ` d'une colonne `@db.Date` (minuit UTC). */
function dayOf(column: Date): string {
  return column.toISOString().slice(0, 10);
}

/**
 * L'état Chorus d'une facture d'organisme public et son échéance effective
 * (T3′) ; rien pour toute autre.
 */
export function chorusViewOf(invoice: MonthlyIssuedInvoice): {
  readonly chorus?: ChorusDepositStatusView;
} {
  const { header } = invoice;
  const chorus = chorusStatusViewOf(
    {
      isCreditNote: header.type === CREDIT_NOTE,
      buyerLegalForm: invoicePayerOf(header.id, header.buyer).legalForm,
      issuedOn: dayOf(header.issuedOn),
      dueOn: header.dueOn === null ? null : dayOf(header.dueOn),
    },
    chorusStandingOfRows(header.id, invoice.chorusDeposits),
  );
  return chorus === null ? {} : { chorus };
}
