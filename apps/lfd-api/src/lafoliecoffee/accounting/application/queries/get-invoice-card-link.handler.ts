import type { InvoiceCardLinkView } from "@lfd/backoffice-contracts";
import { type IQueryHandler, QueryHandler } from "@nestjs/cqrs";

import {
  InvoiceById,
  InvoiceCardRetentions,
  invoiceOfRecord,
} from "../../../../invoicing/channels/readings/index.js";
import { CardSettlementReader } from "../../../../payment/channels/requests/index.js";
import { InvoiceNotFoundError } from "../../domain/errors/invoice-access-errors.js";
import { InvoiceCardLinks } from "../services/invoice-card-links.js";
import { GetInvoiceCardLinkQuery } from "./get-invoice-card-link.query.js";

const NOT_CARD_TO_PAY: InvoiceCardLinkView = {
  cardToPay: false,
  settledOn: null,
  url: null,
  overpaidCents: 0,
};

/**
 * **Le lien d'une facture sur sa fiche staff** (plan
 * `plan-facture-payee-par-lien.md`, § 5.3) : l'adresse du lien vivant, le
 * jour du règlement, et le trop-perçu que le paiement peut encore rendre —
 * la même soustraction que « Rembourser le trop-perçu ». Une pièce d'un autre
 * moyen répond `cardToPay: false` ; une pièce inconnue, 404.
 */
@QueryHandler(GetInvoiceCardLinkQuery)
export class GetInvoiceCardLinkHandler implements IQueryHandler<
  GetInvoiceCardLinkQuery,
  InvoiceCardLinkView
> {
  constructor(
    private readonly invoices: InvoiceById,
    private readonly cardLinks: InvoiceCardLinks,
    private readonly retentions: InvoiceCardRetentions,
    private readonly money: CardSettlementReader,
  ) {}

  /** @throws {InvoiceNotFoundError} aucune pièce sous cet identifiant. */
  async execute(query: GetInvoiceCardLinkQuery): Promise<InvoiceCardLinkView> {
    const invoice = await invoiceOfRecord(await this.invoices.byId(query.invoiceId));
    if (invoice === null) {
      throw new InvoiceNotFoundError(query.invoiceId);
    }
    const standing = (await this.cardLinks.of([invoice])).get(invoice.id);
    if (standing === undefined) {
      return NOT_CARD_TO_PAY;
    }
    return {
      cardToPay: true,
      settledOn: standing.settledOn,
      url: standing.payUrl,
      overpaidCents: await this.overpaidCents(invoice.id),
    };
  }

  private async overpaidCents(invoiceId: string): Promise<number> {
    const retention = await this.retentions.of(invoiceId);
    if (retention === null) {
      return 0;
    }
    const refundable = await this.money.remainderOf(retention.cardPaymentId);
    return Math.max(0, refundable - retention.keptCents);
  }
}
