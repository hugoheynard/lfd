import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import type { NamedPayer } from "../domain/entities/payer-billing-mode-history.js";
import { PayerCardInvoicingHistory } from "../domain/entities/payer-card-invoicing-history.js";
import { PayerCardInvoicingRepository } from "../domain/ports/payer-card-invoicing.repository.js";
import { payerCardGroupingEntryOf } from "./card-invoicing.mapper.js";

/**
 * Adaptateur d'écriture de `payer_card_invoicing` — APPEND-ONLY, même régime
 * que `payer_collection_means` : insertion des segments neufs, pose des
 * annulations.
 */
@Injectable()
export class PrismaPayerCardInvoicingRepository extends PayerCardInvoicingRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async load(legalEntityId: string, payer: NamedPayer): Promise<PayerCardInvoicingHistory> {
    const rows = await this.prisma.payerCardInvoicing.findMany({
      where: { legalEntityId, payerCompanyId: payer.id },
      orderBy: { effectiveFrom: "asc" },
    });
    return PayerCardInvoicingHistory.reconstitute(
      legalEntityId,
      payer,
      rows.map(payerCardGroupingEntryOf),
    );
  }

  async save(history: PayerCardInvoicingHistory): Promise<void> {
    const record = history.toPersistence();
    // Les annulations d'abord : l'index unique des segments vivants refuserait
    // un segment neuf au même instant qu'un segment pas encore annulé.
    for (const entry of record.entries) {
      if (!record.cancelledIds.includes(entry.id) || entry.cancelledAt === null) {
        continue;
      }
      await this.prisma.payerCardInvoicing.updateMany({
        where: { id: entry.id, cancelledAt: null },
        data: { cancelledAt: entry.cancelledAt, cancelledByStaffId: entry.cancelledByStaffId },
      });
    }
    const fresh = record.entries.filter((entry) => record.freshIds.includes(entry.id));
    if (fresh.length > 0) {
      await this.prisma.payerCardInvoicing.createMany({
        data: fresh.map((entry) => ({
          id: entry.id,
          legalEntityId: record.legalEntityId,
          payerCompanyId: record.payerCompanyId,
          effectiveFrom: entry.effectiveFrom,
          grouping: entry.grouping,
          reason: entry.reason,
          createdAt: entry.createdAt,
          createdByStaffId: entry.createdByStaffId,
          cancelledAt: entry.cancelledAt,
          cancelledByStaffId: entry.cancelledByStaffId,
        })),
      });
    }
  }
}
