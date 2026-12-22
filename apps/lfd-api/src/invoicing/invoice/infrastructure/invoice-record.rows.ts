import type { Prisma } from "../../../platform/database/client/client.js";
import type { InvoiceHeader, InvoiceRecord } from "../../channels/readings/invoice-record.js";

/** Ce qu'une tête lit : les colonnes, et le nombre d'avoirs qui la corrigent. */
export const INVOICE_HEADER_SELECT = {
  id: true,
  number: true,
  type: true,
  legalEntityId: true,
  issuingApplication: true,
  buyerKind: true,
  payerCompanyId: true,
  issuedOn: true,
  dueOn: true,
  totalHtCents: true,
  totalVatCents: true,
  totalTtcCents: true,
  prepaidCents: true,
  roundingCents: true,
  paidOn: true,
  correctsInvoiceId: true,
  buyer: true,
  paymentMeans: true,
  nothingDue: true,
  budgetCommitmentNumber: true,
  budgetCommitmentServiceCode: true,
  documentKey: true,
  _count: { select: { creditNotes: true } },
} as const satisfies Prisma.InvoiceSelect;

/** Ce qu'une pièce entière lit : la ligne, ses pièces citées, le numéro corrigé. */
export const INVOICE_RECORD_INCLUDE = {
  references: { orderBy: { position: "asc" } },
  corrects: { select: { number: true } },
  _count: { select: { creditNotes: true } },
} as const satisfies Prisma.InvoiceInclude;

type HeaderRow = Prisma.InvoiceGetPayload<{ select: typeof INVOICE_HEADER_SELECT }>;
type RecordRow = Prisma.InvoiceGetPayload<{ include: typeof INVOICE_RECORD_INCLUDE }>;

/** Ligne → tête. */
export function invoiceHeaderOf(row: HeaderRow): InvoiceHeader {
  const { _count, ...columns } = row;
  return { ...columns, creditNoteCount: _count.creditNotes };
}

/** Ligne → pièce entière. */
export function invoiceRecordOf(row: RecordRow): InvoiceRecord {
  const { _count, corrects, references, createdAt: _createdAt, ...columns } = row;
  return {
    ...columns,
    creditNoteCount: _count.creditNotes,
    correctedInvoiceNumber: corrects?.number ?? null,
    references: references.map(({ invoiceId: _invoiceId, ...reference }) => reference),
  };
}
