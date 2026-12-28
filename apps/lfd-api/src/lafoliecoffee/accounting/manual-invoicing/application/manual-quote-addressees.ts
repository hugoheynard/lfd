import { Injectable } from "@nestjs/common";

import { PayerNoticeContactsReader } from "../../domain/ports/payer-notice-contacts.reader.js";
import {
  invoiceNoticeRecipients,
  oneOffNoticeRecipients,
  type InvoiceRecipient,
} from "../../domain/services/invoice-notice-recipients.js";
import type { ManualQuoteState } from "../domain/entities/manual-quote.js";
import { OneOffBuyersReader } from "../domain/ports/one-off-buyer.repository.js";

/**
 * **À qui part « Votre devis »** (`plan-facture-libre.md`, § 2.12 decies), par
 * la règle de « Votre facture » : un client → ses contacts de facturation (à
 * défaut, son détenteur) ; un acheteur ponctuel → l'adresse saisie avec lui,
 * s'il en a une. Partagé par l'envoi et le détail du devis.
 */
@Injectable()
export class ManualQuoteAddressees {
  constructor(
    private readonly payers: PayerNoticeContactsReader,
    private readonly oneOffs: OneOffBuyersReader,
  ) {}

  async of(quote: ManualQuoteState): Promise<readonly InvoiceRecipient[]> {
    if (quote.buyer.kind === "one_off_existing") {
      const id = quote.buyer.oneOffBuyerId;
      const [oneOff] = await this.oneOffs.byIds([id]);
      return oneOffNoticeRecipients(id, oneOff?.email ?? null);
    }
    const id = quote.buyer.companyId;
    return invoiceNoticeRecipients((await this.payers.contactsOf([id])).get(id), []);
  }
}
