export {
  MemoryInvoiceById,
  MemoryPayerInvoices,
  MemoryKeptStore,
} from "../../../../../invoicing/channels/__tests__/invoice-reader-doubles.js";
import { linkedOrderIds } from "./invoice-issuer-doubles.js";

import type { Invoice } from "../../../../../invoicing/channels/body/index.js";
import { ChorusStandings } from "../../../../../invoicing/channels/readings/index.js";
import { CompanyInvoicesReader } from "../../../domain/ports/company-invoices.reader.js";
import { InvoicePeriodsReader } from "../../../domain/ports/invoice-periods.reader.js";
import {
  InvoiceSettlementFactsReader,
  type InvoiceCollectionFacts,
} from "../../../domain/ports/invoice-settlement-facts.reader.js";
import { SeparateInvoiceOrdersReader } from "../../../domain/ports/separate-invoice-orders.reader.js";
import { InvoiceTransferSettlementReader } from "../../../domain/ports/invoice-transfer-settlement.reader.js";
import type { BillingCycle } from "../../../domain/services/billing-cycle.js";
import type { ChorusDepositStanding } from "../../../../../invoicing/channels/documents/index.js";
import { PayerNoticeContactsReader } from "../../../domain/ports/payer-notice-contacts.reader.js";
import {
  UnpaidAccessReader,
  type UnpaidAccessRole,
} from "../../../domain/ports/unpaid-access.reader.js";
import type { PayerNoticeContacts } from "../../../domain/services/collection-notice-recipient.js";

/** Doublés des lectures de factures émises (E6), chacun héritant de son port. */

/**
 * Le mur de « Mes factures » en mémoire : l'acheteur, ou la société qui a
 * passé un des bons (`orderCompanies` : bon → société ; absent = le payeur).
 */
export class MemoryCompanyInvoices extends CompanyInvoicesReader {
  /** Chaque lecture de liste, avec sa sélection : prouve qu'il n'y en a qu'une. */
  readonly listCalls: (readonly string[] | undefined)[] = [];
  oneCalls = 0;
  constructor(
    private readonly invoices: readonly Invoice[],
    private readonly orderCompanies: ReadonlyMap<string, string> = new Map(),
  ) {
    super();
  }
  visibleTo(companyId: string, onlyIds?: readonly string[]): Promise<readonly Invoice[]> {
    this.listCalls.push(onlyIds);
    return Promise.resolve(
      this.invoices.filter(
        (invoice) =>
          this.sees(invoice, companyId) && (onlyIds === undefined || onlyIds.includes(invoice.id)),
      ),
    );
  }
  oneVisibleTo(invoiceId: string, companyId: string): Promise<Invoice | null> {
    this.oneCalls += 1;
    const invoice = this.invoices.find((candidate) => candidate.id === invoiceId);
    return Promise.resolve(invoice !== undefined && this.sees(invoice, companyId) ? invoice : null);
  }
  private sees(invoice: Invoice, companyId: string): boolean {
    const state = invoice.toState();
    return (
      state.buyer.companyId === companyId ||
      linkedOrderIds(invoice).some((orderId) => this.orderCompanies.get(orderId) === companyId)
    );
  }
}

/** La période de septembre 2026 (mensuel au 1er) — dates comparées entre elles seulement. */
export const SEPTEMBER_2026: BillingCycle = {
  startsAt: new Date("2026-08-31T22:00:00.000Z"),
  closesAt: new Date("2026-09-30T22:00:00.000Z"),
};

export class FixedInvoicePeriods extends InvoicePeriodsReader {
  constructor(private readonly periods: ReadonlyMap<string, BillingCycle>) {
    super();
  }
  periodsOf(invoiceIds: readonly string[]): Promise<ReadonlyMap<string, BillingCycle>> {
    return Promise.resolve(
      new Map([...this.periods].filter(([invoiceId]) => invoiceIds.includes(invoiceId))),
    );
  }
}

/** Le numéro de la commande de chaque facture à part ; aucune par défaut. Retient les lectures. */
export class FixedSeparateOrders extends SeparateInvoiceOrdersReader {
  readonly calls: (readonly string[])[] = [];
  constructor(private readonly numbers: ReadonlyMap<string, string> = new Map()) {
    super();
  }
  orderNumbersOf(invoiceIds: readonly string[]): Promise<ReadonlyMap<string, string>> {
    this.calls.push([...invoiceIds]);
    return Promise.resolve(
      new Map([...this.numbers].filter(([invoiceId]) => invoiceIds.includes(invoiceId))),
    );
  }
}

/** Les faits de prélèvement par pièce ; compte les lectures pour prouver qu'elles vont par lot. */
export class FixedSettlementFacts extends InvoiceSettlementFactsReader {
  readonly calls: (readonly string[])[] = [];
  constructor(private readonly facts: ReadonlyMap<string, InvoiceCollectionFacts> = new Map()) {
    super();
  }
  factsOf(invoiceIds: readonly string[]): Promise<ReadonlyMap<string, InvoiceCollectionFacts>> {
    this.calls.push(invoiceIds);
    return Promise.resolve(
      new Map([...this.facts].filter(([invoiceId]) => invoiceIds.includes(invoiceId))),
    );
  }
}

/** Le jour du virement reçu qui règle chaque pièce ; aucune par défaut. */
export class FixedTransferSettlements extends InvoiceTransferSettlementReader {
  constructor(private readonly days: ReadonlyMap<string, string> = new Map()) {
    super();
  }
  receivedOnOf(invoiceId: string): Promise<string | null> {
    return Promise.resolve(this.days.get(invoiceId) ?? null);
  }
}

/** Le journal de dépôt Chorus de chaque pièce ; aucun par défaut. Retient les lectures. */
export class FixedChorusStandings extends ChorusStandings {
  readonly calls: (readonly string[])[] = [];
  constructor(private readonly standings: ReadonlyMap<string, ChorusDepositStanding> = new Map()) {
    super();
  }
  of(invoiceIds: readonly string[]): Promise<ReadonlyMap<string, ChorusDepositStanding>> {
    this.calls.push([...invoiceIds]);
    return Promise.resolve(
      new Map(
        invoiceIds.flatMap((id) => {
          const standing = this.standings.get(id);
          return standing === undefined ? [] : [[id, standing] as const];
        }),
      ),
    );
  }
}

export class FixedPayerContacts extends PayerNoticeContactsReader {
  constructor(private readonly contacts: ReadonlyMap<string, PayerNoticeContacts>) {
    super();
  }
  contactsOf(companyIds: readonly string[]): Promise<ReadonlyMap<string, PayerNoticeContacts>> {
    return Promise.resolve(
      new Map([...this.contacts].filter(([companyId]) => companyIds.includes(companyId))),
    );
  }
}

/** Le rôle de chaque (utilisateur, société) ; absent = non membre. */
export class FixedRoles extends UnpaidAccessReader {
  constructor(private readonly roles: ReadonlyMap<string, UnpaidAccessRole>) {
    super();
  }
  roleOf(userId: string, companyId: string): Promise<UnpaidAccessRole | null> {
    return Promise.resolve(this.roles.get(`${userId}:${companyId}`) ?? null);
  }
}
