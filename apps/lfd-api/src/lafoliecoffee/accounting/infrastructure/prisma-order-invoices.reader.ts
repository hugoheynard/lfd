import { Injectable } from "@nestjs/common";

import { InvoiceById } from "../../../invoicing/channels/readings/invoice-by-id.js";
import { PrismaService } from "../../../platform/database/prisma.service.js";
import type { Invoice } from "../../../invoicing/invoice/domain/entities/invoice.js";
import { OrderInvoicesReader } from "../domain/ports/order-invoices.reader.js";
import { invoicesOfRecords } from "../../../invoicing/invoice/infrastructure/invoice-records.js";

/**
 * Les pièces d'une commande, par `invoice_order` : la 380 qui porte le bon et
 * les avoirs qui le citent (un avoir de remboursement cite son bon, E5b). La
 * jointure est coupée en deux : les pièces du bon dans `invoice_order`, leur
 * corps au canal de la facture.
 *
 * Pas de mur tenant : lu par le rapprochement (abonné durable) et par une
 * route staff `b2b_accounting` — aucun client ne passe par ici.
 */
@Injectable()
export class PrismaOrderInvoicesReader extends OrderInvoicesReader {
  constructor(
    private readonly prisma: PrismaService,
    private readonly invoiceById: InvoiceById,
  ) {
    super();
  }

  async ofOrder(orderId: string): Promise<readonly Invoice[]> {
    const links = await this.prisma.invoiceOrder.findMany({
      where: { orderId },
      select: { invoiceId: true },
    });
    const records = await this.invoiceById.byIds(links.map((link) => link.invoiceId));
    return invoicesOfRecords(records);
  }
}
