import { Injectable } from "@nestjs/common";

import { BuyerFormInvoices } from "../../../invoicing/channels/readings/buyer-form-invoices.js";
import { InvoiceHeaders } from "../../../invoicing/channels/readings/invoice-headers.js";
import type { InvoiceHeader } from "../../../invoicing/channels/readings/invoice-record.js";
import { EntityNames } from "../../../legal-entities/channels/readings/entity-names.js";
import { PrismaService } from "../../../platform/database/prisma.service.js";
import { COMMERCIAL_INVOICE } from "../../../invoicing/invoice/domain/entities/invoice.types.js";
import {
  ChorusInvoicesReader,
  type ChorusInvoicesFilter,
  type ChorusListedInvoice,
} from "../domain/ports/chorus-invoices.reader.js";
import { isPublicInvoice } from "../../../invoicing/documents/domain/services/public-invoice-due.js";
import {
  chorusListedOf,
  PUBLIC_LEGAL_FORMS,
  withChorusDeposits,
  type ChorusInvoiceRow,
} from "./chorus-deposit-rows.js";

/**
 * La page « Chorus Pro » (T4′). La jointure est coupée en deux : le journal
 * des dépôts est à l'application, les pièces au canal de la facture. La
 * nature publique se lit sur la forme juridique figée de l'acheteur, rejugée
 * par le domaine.
 */
@Injectable()
export class PrismaChorusInvoicesReader extends ChorusInvoicesReader {
  constructor(
    private readonly prisma: PrismaService,
    private readonly entityNames: EntityNames,
    private readonly buyerForms: BuyerFormInvoices,
    private readonly headers: InvoiceHeaders,
  ) {
    super();
  }

  async toDeposit(filter: ChorusInvoicesFilter): Promise<readonly ChorusListedInvoice[]> {
    const journaled = await this.prisma.invoiceChorusDeposit.findMany({
      distinct: ["invoiceId"],
      select: { invoiceId: true },
    });
    const candidates = await this.buyerForms.commercialOf({
      legalForms: PUBLIC_LEGAL_FORMS,
      legalEntityId: filter.legalEntityId,
      exceptIds: journaled.map((row) => row.invoiceId),
    });
    const rows = candidates.filter((header) => header.creditNoteCount === 0);
    return (await this.listed(rows)).filter((invoice) => isPublicInvoice(invoice));
  }

  async deposited(filter: ChorusInvoicesFilter): Promise<readonly ChorusListedInvoice[]> {
    const deposited = await this.prisma.invoiceChorusDeposit.findMany({
      where: { kind: "deposited" },
      distinct: ["invoiceId"],
      select: { invoiceId: true },
    });
    const headers = await this.headers.byIds(deposited.map((row) => row.invoiceId));
    const rows = headers
      .filter((header) => this.matches(header, filter))
      .sort((a, b) => b.number.localeCompare(a.number));
    return (await this.listed(rows))
      .filter((invoice) => isPublicInvoice(invoice))
      .sort((a, b) => (b.standing.depositedOn ?? "").localeCompare(a.standing.depositedOn ?? ""));
  }

  private async listed(headers: readonly InvoiceHeader[]): Promise<readonly ChorusListedInvoice[]> {
    const rows: readonly ChorusInvoiceRow[] = await withChorusDeposits(this.prisma, headers);
    const names = await this.entityNames.namesOf(rows.map((row) => row.legalEntityId));
    return rows.map((row) => chorusListedOf(row, names));
  }

  /** Le filtre que la requête d'une seule table portait : facture, acheteur public, société. */
  private matches(header: InvoiceHeader, filter: ChorusInvoicesFilter): boolean {
    const form = buyerLegalFormOf(header.buyer);
    return (
      header.type === COMMERCIAL_INVOICE &&
      form !== null &&
      PUBLIC_LEGAL_FORMS.includes(form) &&
      (filter.legalEntityId === null || header.legalEntityId === filter.legalEntityId)
    );
  }
}

/** La forme juridique figée de l'acheteur, telle que le JSON la porte ; `null` sinon. */
function buyerLegalFormOf(buyer: unknown): string | null {
  if (typeof buyer !== "object" || buyer === null || !("legalForm" in buyer)) {
    return null;
  }
  return typeof buyer.legalForm === "string" ? buyer.legalForm : null;
}
