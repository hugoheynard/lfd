import { isPublicLegalForm, legalFormSchema } from "@lfd/contracts";

import type { InvoiceHeader } from "../../channels/readings/invoice-record.js";
import type { Prisma } from "../../../platform/database/client/client.js";
import {
  standingOf,
  type ChorusDepositEntry,
  type ChorusDepositKind,
  type ChorusInvoiceFacts,
} from "../domain/entities/chorus-deposit.js";
import { CREDIT_NOTE } from "../../invoice/domain/entities/invoice.types.js";
import { UnreadableInvoiceError } from "../../invoice/domain/errors/invoice-errors.js";
import type { ChorusListedInvoice } from "../domain/ports/chorus-invoices.reader.js";
import type { ChorusDepositStanding } from "../../documents/domain/services/public-invoice-due.js";
import { invoiceBuyerSchema } from "../../invoice/infrastructure/invoice-json.schema.js";
import {
  INVOICE_HEADER_SELECT,
  invoiceHeaderOf,
} from "../../invoice/infrastructure/invoice-record.rows.js";

const DAY_LENGTH = 10;
const KINDS: readonly ChorusDepositKind[] = ["deposited", "rejected", "accepted"];

/** Ce que le dépôt Chorus lit de son journal (`invoice_chorus_deposit`). */
export const CHORUS_DEPOSIT_SELECT = {
  invoiceId: true,
  id: true,
  kind: true,
  occurredOn: true,
  reason: true,
  staffId: true,
  staffName: true,
  recordedAt: true,
} as const satisfies Prisma.InvoiceChorusDepositSelect;

type ChorusDepositRow = Prisma.InvoiceChorusDepositGetPayload<{
  select: typeof CHORUS_DEPOSIT_SELECT;
}>;

/** La tête de la pièce et son journal Chorus. */
export interface ChorusInvoiceRow extends InvoiceHeader {
  readonly chorusDeposits: readonly ChorusDepositRow[];
}

/**
 * Les formes juridiques d'un acheteur public. Le domaine rejuge
 * (`isPublicInvoice`) sur la forme figée de chaque pièce.
 */
export const PUBLIC_LEGAL_FORMS: readonly string[] = legalFormSchema.options.filter((form) =>
  isPublicLegalForm(form),
);

/** Une pièce et son journal Chorus, en une lecture : les deux tables sont au bloc. */
export const CHORUS_INVOICE_SELECT = {
  ...INVOICE_HEADER_SELECT,
  chorusDeposits: { select: CHORUS_DEPOSIT_SELECT },
} as const satisfies Prisma.InvoiceSelect;

export type ChorusInvoiceSelected = Prisma.InvoiceGetPayload<{
  select: typeof CHORUS_INVOICE_SELECT;
}>;

/** Ligne → la tête de la pièce et son journal. */
export function chorusInvoiceRowOf(row: ChorusInvoiceSelected): ChorusInvoiceRow {
  const { chorusDeposits, ...header } = row;
  return { ...invoiceHeaderOf(header), chorusDeposits };
}

export function dayOf(column: Date): string {
  return column.toISOString().slice(0, DAY_LENGTH);
}

/** La facture et ce que le dépôt en juge. Un acheteur illisible : refus technique, jamais deviné. */
export function chorusFactsOf(row: ChorusInvoiceRow): ChorusInvoiceFacts {
  const buyer = invoiceBuyerSchema.safeParse(row.buyer);
  if (!buyer.success) {
    throw new UnreadableInvoiceError(row.id, "buyer");
  }
  return {
    invoiceId: row.id,
    number: row.number,
    payerCompanyId: row.payerCompanyId,
    payerName: buyer.data.name,
    isCreditNote: row.type === CREDIT_NOTE,
    buyerLegalForm: buyer.data.legalForm,
    issuedOn: dayOf(row.issuedOn),
    dueOn: row.dueOn === null ? null : dayOf(row.dueOn),
    creditedOut: row.creditNoteCount > 0,
  };
}

/** Le journal réduit à ses dates, depuis ses lignes lues (sorte, jour, motif). */
export function chorusStandingOfRows(
  invoiceId: string,
  rows: readonly Pick<ChorusDepositRow, "kind" | "occurredOn" | "reason">[],
): ChorusDepositStanding {
  return standingOf(
    rows.map((row) => ({
      kind: kindOf(invoiceId, row.kind),
      occurredOn: dayOf(row.occurredOn),
      reason: row.reason,
    })),
  );
}

function kindOf(invoiceId: string, kind: string): ChorusDepositKind {
  const known = KINDS.find((candidate) => candidate === kind);
  if (known === undefined) {
    throw new UnreadableInvoiceError(invoiceId, "invoice_chorus_deposit.kind");
  }
  return known;
}

/** Une ligne du journal ; une sorte inconnue : refus technique (le CHECK la tient). */
export function chorusEntryOf(invoiceId: string, row: ChorusDepositRow): ChorusDepositEntry {
  return {
    id: row.id,
    kind: kindOf(invoiceId, row.kind),
    occurredOn: dayOf(row.occurredOn),
    reason: row.reason,
    staffId: row.staffId,
    staffName: row.staffName,
    recordedAt: row.recordedAt,
  };
}

/**
 * Une ligne de la page « Chorus Pro ». Le nom de l'entité vient du canal de la
 * société (`EntityNames`), lu une fois pour la page ; une entité absente est
 * un refus technique, jamais un nom inventé.
 */
export function chorusListedOf(
  row: ChorusInvoiceRow,
  entityNames: ReadonlyMap<string, string>,
): ChorusListedInvoice {
  const legalEntityName = entityNames.get(row.legalEntityId);
  if (legalEntityName === undefined) {
    throw new UnreadableInvoiceError(row.id, "legal_entity_id");
  }
  return {
    ...chorusFactsOf(row),
    legalEntityId: row.legalEntityId,
    legalEntityName,
    totalTtcCents: row.totalTtcCents,
    budgetCommitmentNumber: row.budgetCommitmentNumber,
    budgetCommitmentServiceCode: row.budgetCommitmentServiceCode,
    documentAvailable: row.documentKey !== null,
    standing: chorusStandingOfRows(row.id, row.chorusDeposits),
  };
}
