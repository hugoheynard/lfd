import type { JournalFactType } from "@lfd/backoffice-contracts/journal-facts";

import type { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import type { Journal } from "../../../../platform/journal/journal.js";
import type { InvoiceableItem } from "../domain/entities/invoice-line.js";
import type { SupplierInvoice } from "../domain/entities/supplier-invoice.js";
import {
  InvoicedItemNotFoundError,
  InvoiceNumberTakenError,
  SupplierInvoiceNotFoundError,
} from "../domain/errors/supplier-invoice-errors.js";
import type { InvoiceNumberHolders } from "../domain/ports/invoice-number-holders.js";
import type { SupplierInvoiceRepository } from "../domain/ports/supplier-invoice.repository.js";
import { SUPPLIER_INVOICE_SUBJECT } from "../domain/supplier-invoice-facts.js";

/** Les ports d'un geste qui charge, mute et enregistre une facture. */
export interface InvoiceGesturePorts {
  readonly invoices: SupplierInvoiceRepository;
  readonly journal: Journal;
  readonly uow: UnitOfWork;
}

/** La facture, ou 404. */
export async function requireInvoice(
  invoices: SupplierInvoiceRepository,
  id: string,
): Promise<SupplierInvoice> {
  const invoice = await invoices.load(id);
  if (invoice === null) {
    throw new SupplierInvoiceNotFoundError(id);
  }
  return invoice;
}

/** L'article de commande d'une ligne, ou 404. */
export function requireItem(
  items: ReadonlyMap<string, InvoiceableItem>,
  orderItemId: string,
): InvoiceableItem {
  const item = items.get(orderItemId);
  if (item === undefined) {
    throw new InvoicedItemNotFoundError(orderItemId);
  }
  return item;
}

/** @throws {InvoiceNumberTakenError} une AUTRE facture de ce fournisseur, en brouillon ou validée, porte ce numéro. */
export async function assertNumberFree(
  holders: InvoiceNumberHolders,
  invoice: SupplierInvoice,
): Promise<void> {
  const holder = await holders.holderOf(invoice.supplierId, invoice.number);
  if (holder !== null && holder !== invoice.id) {
    throw new InvoiceNumberTakenError(invoice.number);
  }
}

/** Enregistre la facture et inscrit le fait du geste, cité par son numéro, jamais par un montant. */
export async function saveInvoice(
  ports: Pick<InvoiceGesturePorts, "invoices" | "journal">,
  invoice: SupplierInvoice,
  type: JournalFactType,
  detail: Readonly<Record<string, unknown>> = {},
): Promise<void> {
  await ports.invoices.save(invoice);
  await ports.journal.append({
    type,
    subjectType: SUPPLIER_INVOICE_SUBJECT,
    subjectId: invoice.id,
    payload: { subjectLabel: invoice.number, ...detail },
  });
}

/**
 * Le cycle des gestes simples : charger sous verrou, muter par une méthode de
 * l'agrégat, enregistrer et journaliser dans une transaction, et rien si la
 * méthode dit que rien ne change.
 *
 * @param mutate rend le détail du fait, ou `null` si rien ne change.
 */
export async function mutateInvoice(
  ports: InvoiceGesturePorts,
  invoiceId: string,
  type: JournalFactType,
  mutate: (invoice: SupplierInvoice) => Promise<Readonly<Record<string, unknown>> | null>,
): Promise<void> {
  await ports.uow.run(async () => {
    const invoice = await requireInvoice(ports.invoices, invoiceId);
    const detail = await mutate(invoice);
    if (detail !== null) {
      await saveInvoice(ports, invoice, type, detail);
    }
  });
}

/** Comment le journal cite un article de commande. */
export function citedItem(item: InvoiceableItem): Readonly<Record<string, unknown>> {
  return { orderItemId: item.orderItemId, order: item.orderReference, sku: item.sku };
}
