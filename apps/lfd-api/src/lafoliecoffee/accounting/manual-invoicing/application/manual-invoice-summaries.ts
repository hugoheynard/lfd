import type { ManualCreditNoteView, ManualInvoiceSummaryView } from "@lfd/backoffice-contracts";

import {
  INVOICE_BUYER_KINDS,
  UnreadableInvoiceError,
  type InvoiceBuyerKind,
} from "../../../../invoicing/channels/body/index.js";
import {
  invoiceBuyerSchema,
  SelectedInvoiceHeaders,
  type InvoiceHeader,
} from "../../../../invoicing/channels/readings/index.js";
import { EntityNames } from "../../../../legal-entities/channels/readings/index.js";
import { AccountingActivitiesReader } from "../domain/ports/accounting-activity.repository.js";

/** Les lectures dont une ligne de la liste des factures libres a besoin. */
export interface ManualInvoiceSummaryReaders {
  readonly headers: SelectedInvoiceHeaders;
  readonly activities: AccountingActivitiesReader;
  readonly entities: EntityNames;
}

/** `AAAA-MM-JJ` d'une colonne `DATE`, rendue à minuit UTC. */
function dayOf(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function buyerOf(header: InvoiceHeader): { name: string; kind: InvoiceBuyerKind } {
  const buyer = invoiceBuyerSchema.safeParse(header.buyer);
  if (!buyer.success) {
    throw new UnreadableInvoiceError(header.id, "buyer");
  }
  const kind = INVOICE_BUYER_KINDS.find((known) => known === header.buyerKind);
  if (kind === undefined) {
    throw new UnreadableInvoiceError(header.id, "buyer_kind");
  }
  return { name: buyer.data.name, kind };
}

/**
 * **Les factures libres, telles que la liste les montre** : chacune, son
 * activité, ses avoirs et ce qu'un avoir peut encore reprendre. Les avoirs
 * sont lus parmi les pièces libres (`pieceIds`), en une requête ; les noms
 * de société et d'activité, en une chacune.
 *
 * @param pieceIds toutes les pièces libres d'où les avoirs se lisent.
 * @param activityOf pièce → activité, lue dans `manual_invoice`.
 */
export async function manualInvoiceSummariesOf(
  readers: ManualInvoiceSummaryReaders,
  invoices: readonly InvoiceHeader[],
  pieceIds: readonly string[],
  activityOf: ReadonlyMap<string, string>,
): Promise<ManualInvoiceSummaryView[]> {
  const invoiceIds = invoices.map((invoice) => invoice.id);
  const activityIds = [...new Set(invoiceIds.map((id) => activityOf.get(id) ?? ""))];
  const [creditNotes, activities, entityNames] = await Promise.all([
    readers.headers.select({ amongIds: pieceIds, type: "381", correcting: invoiceIds }),
    readers.activities.byIds(activityIds),
    readers.entities.namesOf([...new Set(invoices.map((invoice) => invoice.legalEntityId))]),
  ]);
  const activityNames = new Map(activities.map((activity) => [activity.id, activity.name]));
  return invoices.map((invoice) => {
    const activityId = activityOf.get(invoice.id) ?? "";
    return summaryOf(invoice, {
      creditNotes: creditNotes.filter((note) => note.correctsInvoiceId === invoice.id),
      activity: { id: activityId, name: activityNames.get(activityId) ?? null },
      entityName: entityNames.get(invoice.legalEntityId) ?? null,
    });
  });
}

function summaryOf(
  invoice: InvoiceHeader,
  context: {
    readonly creditNotes: readonly InvoiceHeader[];
    readonly activity: ManualInvoiceSummaryView["activity"];
    readonly entityName: string | null;
  },
): ManualInvoiceSummaryView {
  const buyer = buyerOf(invoice);
  const creditNotes: ManualCreditNoteView[] = [...context.creditNotes].reverse().map((note) => ({
    id: note.id,
    number: note.number,
    issuedOn: dayOf(note.issuedOn),
    totalTtcCents: note.totalTtcCents,
  }));
  const credited = creditNotes.reduce((sum, note) => sum + note.totalTtcCents, 0);
  return {
    id: invoice.id,
    number: invoice.number,
    legalEntity: { id: invoice.legalEntityId, name: context.entityName },
    issuedOn: dayOf(invoice.issuedOn),
    dueOn: invoice.dueOn === null ? null : dayOf(invoice.dueOn),
    buyerId: invoice.payerCompanyId,
    buyerName: buyer.name,
    buyerKind: buyer.kind,
    activity: context.activity,
    totalHtCents: invoice.totalHtCents,
    totalTtcCents: invoice.totalTtcCents,
    nothingDue: invoice.nothingDue,
    creditNotes,
    remainingCreditableCents: invoice.nothingDue
      ? 0
      : Math.max(0, invoice.totalTtcCents - credited),
  };
}
