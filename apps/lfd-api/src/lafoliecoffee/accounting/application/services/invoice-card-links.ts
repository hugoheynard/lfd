import { Injectable } from "@nestjs/common";

import {
  INVOICE_PAYMENT_SUBJECT,
  isCardToPay,
  type Invoice,
} from "../../../../invoicing/channels/body/index.js";
import { InvoiceCardSettlements } from "../../../../invoicing/channels/readings/index.js";
import { PayLinks } from "../../../../payment/channels/requests/index.js";
import { parisDayOf } from "../../domain/services/collection-test-file.js";

/** Ce qu'une page sait d'une facture à payer par carte sur son lien. */
export interface InvoiceCardLinkStanding {
  /** Le jour (Paris) où son lien l'a réglée ; `null` tant qu'il ne l'a pas fait. */
  readonly settledOn: string | null;
  /**
   * L'adresse du lien vivant, à suivre ou recopier ; `null` : aucun lien
   * vivant, ou la facture est réglée — il n'y a plus rien à payer.
   */
  readonly payUrl: string | null;
}

/**
 * **Les factures à payer par carte d'une page** (plan
 * `plan-facture-payee-par-lien.md`, § 5.3) — réglée ou pas, et l'adresse de
 * son lien vivant. Deux lectures pour toute la page, quel que soit le
 * nombre de pièces : le registre des règlements de `invoicing`, puis
 * `PayLinks.urlsOf`. Une facture d'un autre moyen n'y est pas.
 */
@Injectable()
export class InvoiceCardLinks {
  constructor(
    private readonly settlements: InvoiceCardSettlements,
    private readonly payLinks: PayLinks,
  ) {}

  async of(invoices: readonly Invoice[]): Promise<ReadonlyMap<string, InvoiceCardLinkStanding>> {
    const ids = invoices
      .filter((invoice) => !invoice.isCreditNote && isCardToPay(invoice.toState()))
      .map((invoice) => invoice.id);
    if (ids.length === 0) {
      return new Map();
    }
    const [settled, urls] = await Promise.all([
      this.settlements.of(ids),
      this.payLinks.urlsOf(ids.map((id) => ({ type: INVOICE_PAYMENT_SUBJECT, id }))),
    ]);
    const urlOf = new Map(urls.map((entry) => [entry.subject.id, entry.url]));
    return new Map(
      ids.map((id) => {
        const record = settled.get(id);
        return [
          id,
          {
            settledOn: record === undefined ? null : parisDayOf(record.settledAt),
            payUrl: record === undefined ? (urlOf.get(id) ?? null) : null,
          },
        ];
      }),
    );
  }
}
