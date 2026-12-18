import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { InvoiceById } from "../../../../invoicing/channels/readings/index.js";
import { PayLinks } from "../../../../payment/channels/requests/index.js";
import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { cardToPayInvoiceOrFail, invoiceSubject } from "../invoice-card-link-support.js";
import { RevokeInvoiceCardLinkCommand } from "./revoke-invoice-card-link.command.js";

/**
 * Révoque le lien vivant d'une facture à payer par carte, comme celui d'une
 * demande de paiement libre. Sans lien vivant, rien ne s'écrit : le geste
 * redemandé est sans effet. Une intention déjà ouverte chez le prestataire
 * peut encore aboutir : un paiement qui arrive règle la facture quand même
 * (le sujet ne refuse jamais un encaissement).
 */
@CommandHandler(RevokeInvoiceCardLinkCommand)
export class RevokeInvoiceCardLinkHandler implements ICommandHandler<
  RevokeInvoiceCardLinkCommand,
  void
> {
  constructor(
    private readonly invoices: InvoiceById,
    private readonly payLinks: PayLinks,
    private readonly uow: UnitOfWork,
  ) {}

  /**
   * @throws {InvoiceNotFoundError} aucune pièce sous cet identifiant.
   * @throws {InvoiceNotPaidByLinkError} une pièce d'un autre moyen.
   * @throws {InvalidPayLinkError} motif vide ou trop long.
   */
  async execute(command: RevokeInvoiceCardLinkCommand): Promise<void> {
    const invoice = await cardToPayInvoiceOrFail(this.invoices, command.invoiceId);
    await this.uow.run(async () => {
      await this.payLinks.revoke(invoiceSubject(invoice.id), command.reason);
    });
  }
}
