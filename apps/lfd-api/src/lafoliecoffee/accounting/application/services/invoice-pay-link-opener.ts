import { Injectable } from "@nestjs/common";

import {
  INVOICE_PAYMENT_SUBJECT,
  isCardToPay,
  type Invoice,
} from "../../../../invoicing/channels/body/index.js";
import { PayLinks, SYSTEM_PAY_LINK_AUTHOR } from "../../../../payment/channels/requests/index.js";

/**
 * L'application qui ouvre le lien d'une facture au compte — une origine du
 * registre (`platform/config/pay-link-origins.ts`), valeur persistée.
 */
export const ACCOUNT_INVOICE_LINK_ORIGIN = "lafoliecoffee";

/**
 * **Le lien de paiement d'une facture à payer par carte** (plan
 * `plan-facture-payee-par-lien.md`, § 5.2 et S10) — ouvert par l'application
 * qui émet la facture, dans SA transaction d'émission, sans réseau (garanti
 * par le port). Une facture d'un autre moyen n'ouvre rien.
 *
 * Idempotent par construction : `PayLinks.open` rend le lien vivant du sujet
 * s'il en a déjà un. Le lien n'expire pas ; il meurt quand la facture est
 * réglée ou créditée en totalité (décidé par Hugo le 2026-12-18).
 */
@Injectable()
export class InvoicePayLinkOpener {
  constructor(private readonly payLinks: PayLinks) {}

  /**
   * @throws {PayLinkOriginWithoutRootError} l'adresse publique n'est pas configurée :
   *   l'émission est refusée et nommée, plutôt qu'une facture sans lien.
   */
  async openFor(invoice: Invoice): Promise<void> {
    const state = invoice.toState();
    if (!isCardToPay(state)) {
      return;
    }
    await this.payLinks.open(
      { type: INVOICE_PAYMENT_SUBJECT, id: state.id },
      {
        origin: ACCOUNT_INVOICE_LINK_ORIGIN,
        payerLabel: state.buyer.name,
        by: SYSTEM_PAY_LINK_AUTHOR,
        byLabel: null,
      },
    );
  }
}
