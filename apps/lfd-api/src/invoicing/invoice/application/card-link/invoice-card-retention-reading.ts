import { Injectable } from "@nestjs/common";

import {
  InvoiceCardRetentions,
  type InvoiceCardRetention,
} from "../../../channels/readings/invoice-card-retentions.js";
import { isLinkPayable } from "../../domain/services/invoice-card-due.js";
import { InvoiceCardReading } from "./invoice-card-reading.js";

/** La lecture publiée de ce qu'une facture réglée par carte garde — sur la position du sujet `invoice`. */
@Injectable()
export class InvoiceCardRetentionReading extends InvoiceCardRetentions {
  constructor(private readonly reading: InvoiceCardReading) {
    super();
  }

  async of(invoiceId: string): Promise<InvoiceCardRetention | null> {
    const { invoice, settlement, due } = await this.reading.positionOf(invoiceId);
    if (!isLinkPayable(invoice) || settlement === null) {
      return null;
    }
    const state = settlement.toState();
    return {
      invoiceId,
      number: invoice.number,
      cardPaymentId: state.cardPaymentId,
      keptCents: due.beforeCardCents,
    };
  }
}
