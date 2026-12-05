import { Injectable } from "@nestjs/common";

import type { Prisma } from "../../../platform/database/client/client.js";
import { PrismaService } from "../../../platform/database/prisma.service.js";
import type { InvoiceHeader } from "../../channels/readings/invoice-record.js";
import {
  TransferInvoiceCandidates,
  type TransferInvoiceCandidatesQuery,
} from "../../channels/readings/transfer-invoice-candidates.js";
import { INVOICE_HEADER_SELECT, invoiceHeaderOf } from "./invoice-record.rows.js";

/** `380` : une facture commerciale (UNTDID 1001). */
const COMMERCIAL_INVOICE = "380";

/** Moyen figé OU payeur donné, sans règlement au registre (`NOT EXISTS`), et les filtres : une requête. */
@Injectable()
export class PrismaTransferInvoiceCandidates extends TransferInvoiceCandidates {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async of(query: TransferInvoiceCandidatesQuery): Promise<readonly InvoiceHeader[]> {
    const means: Prisma.InvoiceWhereInput[] = [
      { paymentMeans: { path: ["code"], equals: query.meansCode } },
      ...query.alsoPayers.map(({ legalEntityId, payerCompanyId }) => ({
        legalEntityId,
        payerCompanyId,
      })),
    ];
    const rows = await this.prisma.invoice.findMany({
      where: {
        type: COMMERCIAL_INVOICE,
        // Une facture rien à payer n'attend aucun virement.
        nothingDue: false,
        OR: means,
        transferSettlement: { is: null },
        ...(query.legalEntityId === null ? {} : { legalEntityId: query.legalEntityId }),
        ...(query.payerCompanyId === null ? {} : { payerCompanyId: query.payerCompanyId }),
      },
      select: INVOICE_HEADER_SELECT,
      orderBy: { number: "asc" },
    });
    return rows.map(invoiceHeaderOf);
  }
}
