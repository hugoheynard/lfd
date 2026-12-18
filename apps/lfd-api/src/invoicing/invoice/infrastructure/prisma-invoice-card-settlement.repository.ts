import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import { InvoiceCardSettlement } from "../domain/entities/invoice-card-settlement.js";
import { InvoiceCardSettlementRepository } from "../domain/ports/invoice-card-settlement.repository.js";

/**
 * `load` → `InvoiceCardSettlement.restore`, `save` ← `toState`. L'écriture
 * crée la ligne, ou ne met à jour que le remboursé : le déclencheur
 * `invoice_card_settlement_guard` refuse tout autre changement.
 */
@Injectable()
export class PrismaInvoiceCardSettlementRepository extends InvoiceCardSettlementRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async load(invoiceId: string): Promise<InvoiceCardSettlement | null> {
    const row = await this.prisma.invoiceCardSettlement.findUnique({
      where: { invoiceId },
      select: {
        invoiceId: true,
        cardPaymentId: true,
        amountCents: true,
        refundedCents: true,
        settledAt: true,
      },
    });
    return row === null ? null : InvoiceCardSettlement.restore(row);
  }

  async save(settlement: InvoiceCardSettlement): Promise<void> {
    const state = settlement.toState();
    await this.prisma.invoiceCardSettlement.upsert({
      where: { invoiceId: state.invoiceId },
      create: state,
      update: { refundedCents: state.refundedCents },
    });
  }
}
