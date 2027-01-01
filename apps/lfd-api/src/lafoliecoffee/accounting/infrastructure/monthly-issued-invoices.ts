import { readPace } from "../../../platform/database/read-pace.js";
import type { ChorusDepositStatusView } from "@lfd/contracts";

import type { ChorusStandings } from "../../../invoicing/channels/readings/chorus-standings.js";
import type { InvoiceHeaders } from "../../../invoicing/channels/readings/invoice-headers.js";
import type { InvoiceHeader } from "../../../invoicing/channels/readings/invoice-record.js";
import type { PrismaService } from "../../../platform/database/prisma.service.js";
import { CREDIT_NOTE } from "../../../invoicing/channels/body/index.js";
import type { ChorusDepositStanding } from "../../../invoicing/channels/documents/index.js";
import { chorusStatusViewOf } from "../../../invoicing/channels/readings/index.js";
import { invoiceHeaderLookup } from "./invoice-header-lookup.js";
import { invoicePayerOf } from "./invoice-payer-name.js";

/** Une facture émise d'une clôture : sa tête, son état Chorus, le nombre de ses bons. */
export interface MonthlyIssuedInvoice {
  readonly header: InvoiceHeader;
  /** `null` : aucun dépôt noté. */
  readonly standing: ChorusDepositStanding | null;
  readonly orderCount: number;
}

/** Les lectures du bloc qu'une clôture compose : la tête des pièces, leur état Chorus. */
export interface MonthlyIssuedReadings {
  readonly headers: InvoiceHeaders;
  readonly chorus: ChorusStandings;
}

/**
 * Les factures émises d'une clôture : la tête et l'état Chorus au canal de
 * la facture, le compte des bons dans les tables de la comptabilité — trois
 * requêtes, quel que soit le nombre de pièces.
 */
export async function monthlyIssuedInvoices(
  prisma: PrismaService,
  readings: MonthlyIssuedReadings,
  invoiceIds: readonly string[],
): Promise<(invoiceId: string) => MonthlyIssuedInvoice> {
  const start = readPace();
  const [headerOf, standings, counts] = await Promise.all([
    start(() => invoiceHeaderLookup(readings.headers, invoiceIds)),
    start(() => readings.chorus.of(invoiceIds)),
    start(() => orderCounts(prisma, invoiceIds)),
  ]);
  const countOf = new Map(counts.map((row) => [row.invoiceId, row._count._all]));
  return (invoiceId) => ({
    header: headerOf(invoiceId),
    standing: standings.get(invoiceId) ?? null,
    orderCount: countOf.get(invoiceId) ?? 0,
  });
}

function orderCounts(prisma: PrismaService, invoiceIds: readonly string[]) {
  return invoiceIds.length === 0
    ? Promise.resolve([])
    : prisma.invoiceOrder.groupBy({
        by: ["invoiceId"],
        where: { invoiceId: { in: [...invoiceIds] } },
        _count: { _all: true },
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
    invoice.standing,
  );
  return chorus === null ? {} : { chorus };
}
