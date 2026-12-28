import { Injectable } from "@nestjs/common";

import { COMPANY_BUYER_KIND, type Invoice } from "../../../../invoicing/channels/body/index.js";
import { OneOffBuyersReader } from "../../manual-invoicing/domain/ports/one-off-buyer.repository.js";
import { InvoiceSiteContactsReader } from "../../domain/ports/invoice-site-contacts.reader.js";
import { PayerNoticeContactsReader } from "../../domain/ports/payer-notice-contacts.reader.js";
import {
  invoiceNoticeRecipients,
  oneOffNoticeRecipients,
  type InvoiceRecipient,
} from "../../domain/services/invoice-notice-recipients.js";

/**
 * **À qui part « Votre facture »**, selon la sorte d'acheteur de la pièce :
 *
 * - une société de l'annuaire : ses contacts de facturation (à défaut, son
 *   détenteur) et les rôles facturation des sous-comptes de ses bons (Q3) ;
 * - un acheteur ponctuel : l'adresse saisie avec lui, s'il en a une
 *   (`plan-facture-libre.md`, § 2.12 nonies).
 *
 * Partagé par l'envoi et par le détail d'une facture libre, qui montre à qui
 * l'e-mail part : les deux lisent la même règle.
 */
@Injectable()
export class InvoiceNoticeAddressees {
  constructor(
    private readonly payers: PayerNoticeContactsReader,
    private readonly sites: InvoiceSiteContactsReader,
    private readonly oneOffs: OneOffBuyersReader,
  ) {}

  /** @param orderIds les bons de la facture, par rang ; vide pour une facture libre. */
  async of(invoice: Invoice, orderIds: readonly string[]): Promise<readonly InvoiceRecipient[]> {
    const state = invoice.toState();
    const payerId = state.buyer.companyId;
    if (state.buyerKind !== COMPANY_BUYER_KIND) {
      const [oneOff] = await this.oneOffs.byIds([payerId]);
      return oneOffNoticeRecipients(payerId, oneOff?.email ?? null);
    }
    const payer = (await this.payers.contactsOf([payerId])).get(payerId);
    const sites = await this.sites.billingContactsOf(orderIds, payerId);
    return invoiceNoticeRecipients(payer, sites);
  }
}
