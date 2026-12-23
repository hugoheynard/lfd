import type {
  EstablishedRetailInvoiceView,
  RetailInvoiceDeskView,
} from "@lfd/backoffice-contracts";
import { type IQueryHandler, QueryHandler } from "@nestjs/cqrs";

import type { Invoice } from "../../../../../invoicing/channels/body/index.js";
import { ManualInvoiceNoticeStatus } from "../../../manual-invoicing/application/manual-invoice-notice-status.js";
import { RetailBuyerPrefillReader } from "../../domain/ports/retail-buyer-prefill.reader.js";
import { PastRetailSaleDesk } from "../services/past-retail-sale-desk.js";
import { RetailInvoiceEligibility } from "../services/retail-invoice-eligibility.js";
import { GetRetailInvoiceDeskQuery } from "./get-retail-invoice-desk.query.js";

/**
 * Ce que la fiche commande affiche : le geste et ce qu'on sait déjà de
 * l'acheteur, ou la facture, ou la raison qui empêche d'en établir une.
 *
 * @throws {RetailSaleOrderNotFoundError}
 */
@QueryHandler(GetRetailInvoiceDeskQuery)
export class GetRetailInvoiceDeskHandler implements IQueryHandler<
  GetRetailInvoiceDeskQuery,
  RetailInvoiceDeskView
> {
  constructor(
    private readonly eligibility: RetailInvoiceEligibility,
    private readonly prefills: RetailBuyerPrefillReader,
    private readonly notices: ManualInvoiceNoticeStatus,
    private readonly pastSales: PastRetailSaleDesk,
  ) {}

  async execute({ orderId }: GetRetailInvoiceDeskQuery): Promise<RetailInvoiceDeskView> {
    const standing = await this.eligibility.of(orderId);
    const { orderNumber } = standing;
    if (standing.kind === "issuable") {
      const prefill = await this.prefills.prefillOf(orderId);
      return { orderId, orderNumber, refusal: null, prefill, invoice: null };
    }
    const pastSale = standing.kind === "refused" ? await this.pastSales.of(orderId) : null;
    return {
      orderId,
      orderNumber,
      refusal: standing.refusal.message,
      prefill: null,
      invoice:
        standing.kind === "issued"
          ? await this.establishedOf(standing.invoice, standing.creditNotes)
          : null,
      ...(pastSale === null ? {} : { pastSale }),
    };
  }

  private async establishedOf(
    invoice: Invoice,
    creditNotes: readonly Invoice[],
  ): Promise<EstablishedRetailInvoiceView> {
    const { id, number, issuedOn, buyer, documentKey } = invoice.toState();
    return {
      invoiceId: id,
      number,
      issuedOn,
      buyerName: buyer.name,
      totalTtcCents: invoice.totalTtcCents,
      creditedTtcCents: creditNotes.reduce((sum, note) => sum + note.totalTtcCents, 0),
      documentAvailable: documentKey !== null,
      notice: await this.notices.of(invoice),
    };
  }
}
