import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import { Clock } from "../../../platform/time/clock.js";
import {
  InvoiceSettlements,
  type TransferSettlementRequest,
} from "../../channels/requests/invoice-settlements.js";
import { InvoiceSettlementRefusedError } from "../domain/errors/invoice-settlement-errors.js";

/**
 * Écrit dans la transaction de l'appelant. Le refus se juge en TypeScript
 * avant l'écriture ; la clé primaire (une facture, un règlement) le double
 * en base, pour une course que le verrou des bons de l'appelant ferme déjà.
 */
@Injectable()
export class PrismaInvoiceSettlements extends InvoiceSettlements {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
  ) {
    super();
  }

  async recordTransfer(request: TransferSettlementRequest): Promise<void> {
    const invoiceIds = [...new Set(request.invoiceIds)];
    if (invoiceIds.length === 0) {
      return;
    }
    const settled = await this.prisma.invoiceTransferSettlement.findFirst({
      where: { invoiceId: { in: invoiceIds } },
      select: { invoice: { select: { id: true, number: true } } },
      orderBy: { invoiceId: "asc" },
    });
    if (settled !== null) {
      throw new InvoiceSettlementRefusedError(settled.invoice.id, settled.invoice.number);
    }
    const settledAt = this.clock.now();
    await this.prisma.invoiceTransferSettlement.createMany({
      data: invoiceIds.map((invoiceId) => ({
        invoiceId,
        bankTransferRef: request.bankTransferRef,
        settledAt,
      })),
    });
  }
}
