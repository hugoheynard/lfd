import { Injectable } from "@nestjs/common";

import {
  type CardSubject,
  LinkableSubject,
  type SubjectQuote,
} from "../../../../payment/channels/subjects/index.js";
import { INVOICE_PAYMENT_SUBJECT } from "../../domain/entities/invoice.types.js";
import { InvoiceNotPayableByCardError } from "../../domain/errors/invoice-card-settlement-errors.js";
import { invoiceCardStandingOf, isLinkPayable } from "../../domain/services/invoice-card-due.js";
import { InvoiceCardReading } from "./invoice-card-reading.js";

/**
 * **« Combien, et pour qui ? » pour une facture** (plan
 * `plan-facture-payee-par-lien.md`, § 4.2) — l'implémentation `invoice` de
 * `LinkableSubject`, reliée par `appBootstrap/wiring/payment/pay-link-feed.module.ts`.
 *
 * Le reste dû au moment de l'ouverture de la page : TTC + arrondi − avoirs
 * émis − règlement déjà rangé. Jamais figé sur le lien. Le vendeur figé
 * encaisse, l'acheteur figé paie, le numéro est la référence, l'échéance
 * celle de la pièce.
 */
@Injectable()
export class InvoiceLinkableSubject extends LinkableSubject {
  readonly subjectType = INVOICE_PAYMENT_SUBJECT;

  constructor(private readonly reading: InvoiceCardReading) {
    super();
  }

  /**
   * @throws {InvoiceNotFoundError} aucune pièce sous cet identifiant.
   * @throws {InvoiceNotPayableByCardError} un avoir, ou une facture d'un autre moyen.
   */
  async quote(subject: CardSubject): Promise<SubjectQuote> {
    const { invoice, due } = await this.reading.positionOf(subject.id);
    if (!isLinkPayable(invoice)) {
      throw new InvoiceNotPayableByCardError(invoice.number);
    }
    const standing = invoiceCardStandingOf(due);
    if (!standing.payable) {
      return standing;
    }
    const state = invoice.toState();
    return {
      payable: true,
      amountCents: standing.amountCents,
      payeeName: state.seller.name,
      payerName: state.buyer.name,
      reference: state.number,
      dueOn: state.dueOn,
    };
  }
}
