import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import {
  InvoiceById,
  InvoiceCardSettlements,
} from "../../../../invoicing/channels/readings/index.js";
import { PayLinks } from "../../../../payment/channels/requests/index.js";
import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { StaffAuthorDirectory } from "../../../../staff/directory/domain/staff-author-directory.js";
import { InvoiceAlreadySettledByCardError } from "../../domain/errors/invoice-card-link-errors.js";
import { cardToPayInvoiceOrFail, invoiceSubject } from "../invoice-card-link-support.js";
import { ACCOUNT_INVOICE_LINK_ORIGIN } from "../services/invoice-pay-link-opener.js";
import { ReopenInvoiceCardLinkCommand } from "./reopen-invoice-card-link.command.js";

/**
 * Rouvre le lien d'une facture à payer par carte, au nom du staff qui le
 * fait. Idempotent par construction : un lien vivant est rendu tel quel
 * (`PayLinks.open`). Une facture déjà réglée par son lien est refusée — il
 * n'y a plus rien à payer ; une facture créditée en totalité garde sa page,
 * qui le dit.
 */
@CommandHandler(ReopenInvoiceCardLinkCommand)
export class ReopenInvoiceCardLinkHandler implements ICommandHandler<
  ReopenInvoiceCardLinkCommand,
  void
> {
  constructor(
    private readonly invoices: InvoiceById,
    private readonly settlements: InvoiceCardSettlements,
    private readonly payLinks: PayLinks,
    private readonly authors: StaffAuthorDirectory,
    private readonly uow: UnitOfWork,
  ) {}

  /**
   * @throws {InvoiceNotFoundError} aucune pièce sous cet identifiant.
   * @throws {InvoiceNotPaidByLinkError} une pièce d'un autre moyen.
   * @throws {InvoiceAlreadySettledByCardError} déjà réglée par son lien.
   */
  async execute(command: ReopenInvoiceCardLinkCommand): Promise<void> {
    const invoice = await cardToPayInvoiceOrFail(this.invoices, command.invoiceId);
    if ((await this.settlements.of([invoice.id])).has(invoice.id)) {
      throw new InvoiceAlreadySettledByCardError(invoice.number);
    }
    // Le nom de l'auteur, figé sur le lien : `payment` ne lit pas l'annuaire.
    // Fiche introuvable : `null`, jamais un nom inventé.
    const byLabel = (await this.authors.identify([command.staffUserId])).nameOf(
      command.staffUserId,
    );
    await this.uow.run(async () => {
      await this.payLinks.open(invoiceSubject(invoice.id), {
        origin: ACCOUNT_INVOICE_LINK_ORIGIN,
        payerLabel: invoice.toState().buyer.name,
        by: command.staffUserId,
        byLabel,
      });
    });
  }
}
