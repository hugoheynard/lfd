import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import type { Invoice } from "../../../invoicing/invoice/domain/entities/invoice.js";
import { InvoiceAssemblyError } from "../../../invoicing/invoice/domain/errors/invoice-errors.js";
import { InvoiceOrderIdsReader, InvoiceOrderLinks } from "../domain/ports/invoice-order-links.js";
import type { CitedOrder } from "../domain/services/guarded-order-references.js";
import { invoiceFreeDeliveryColumn } from "../../../invoicing/invoice/infrastructure/invoice-free-delivery.columns.js";

/** Un jour local écrit à minuit UTC : la colonne est un DATE, sans fuseau. */
function dayColumn(day: string): Date {
  return new Date(`${day}T00:00:00.000Z`);
}

/**
 * `invoice_order`, écrit depuis les pièces citées de la pièce émise — leur
 * copie figée, tenue par `invoice_order_immutable` — et la commande de
 * chaque bon cité, au même rang.
 */
@Injectable()
export class PrismaInvoiceOrderLinks extends InvoiceOrderLinks {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async link(invoice: Invoice, cited: readonly CitedOrder[]): Promise<void> {
    const state = invoice.toState();
    if (
      cited.length !== state.orders.length ||
      cited.some((order, rank) => order.reference !== state.orders[rank]?.reference)
    ) {
      throw new InvoiceAssemblyError(state.number, "les bons cités ne sont pas ceux de la pièce");
    }
    if (cited.length === 0) {
      return;
    }
    await this.prisma.invoiceOrder.createMany({
      // Rang pour rang : la garde ci-dessus a vérifié qu'ils se répondent.
      data: cited
        .flatMap(({ orderId }, position) => {
          const order = state.orders[position];
          return order === undefined ? [] : [{ order, orderId, position }];
        })
        .map(({ order, orderId, position }) => ({
          invoiceId: state.id,
          invoiceType: state.type,
          position,
          orderId,
          orderNumber: order.reference,
          receivedOn: order.receivedOn === null ? null : dayColumn(order.receivedOn),
          deliveryNoteNumbers: [...(order.deliveryNoteNumbers ?? [])],
          freeDelivery: invoiceFreeDeliveryColumn(order.freeDelivery),
          // Figés à l'INSERT, tenus par `invoice_order_immutable` ; le HT est
          // NULL sur un avoir, qui ne le porte pas.
          externalOrderNumber: order.externalOrderNumber ?? null,
          pretaxCents: order.pretaxCents ?? null,
        })),
    });
  }
}

/** Les commandes d'une pièce, lues dans `invoice_order`, par rang. */
@Injectable()
export class PrismaInvoiceOrderIdsReader extends InvoiceOrderIdsReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async orderIdsOf(invoiceIds: readonly string[]): Promise<ReadonlyMap<string, readonly string[]>> {
    const rows = await this.prisma.invoiceOrder.findMany({
      where: { invoiceId: { in: [...invoiceIds] } },
      select: { invoiceId: true, orderId: true },
      orderBy: { position: "asc" },
    });
    const byInvoice = new Map<string, string[]>();
    for (const row of rows) {
      byInvoice.set(row.invoiceId, [...(byInvoice.get(row.invoiceId) ?? []), row.orderId]);
    }
    return byInvoice;
  }
}
