import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import {
  BuyerFormInvoices,
  type BuyerFormInvoicesQuery,
} from "../../channels/readings/buyer-form-invoices.js";
import type { InvoiceHeader } from "../../channels/readings/invoice-record.js";
import { INVOICE_HEADER_SELECT, invoiceHeaderOf } from "./invoice-record.rows.js";

/** `380` : une facture commerciale (UNTDID 1001). */
const COMMERCIAL_INVOICE = "380";

/** La forme juridique figée se lit dans le JSON `buyer` : une requête. */
@Injectable()
export class PrismaBuyerFormInvoices extends BuyerFormInvoices {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async commercialOf(query: BuyerFormInvoicesQuery): Promise<readonly InvoiceHeader[]> {
    if (query.legalForms.length === 0) {
      return [];
    }
    const rows = await this.prisma.invoice.findMany({
      where: {
        type: COMMERCIAL_INVOICE,
        OR: query.legalForms.map((form) => ({ buyer: { path: ["legalForm"], equals: form } })),
        ...(query.legalEntityId === null ? {} : { legalEntityId: query.legalEntityId }),
        ...(query.exceptIds.length === 0 ? {} : { id: { notIn: [...query.exceptIds] } }),
      },
      select: INVOICE_HEADER_SELECT,
      orderBy: [{ issuedOn: "asc" }, { number: "asc" }],
    });
    return rows.map(invoiceHeaderOf);
  }
}
