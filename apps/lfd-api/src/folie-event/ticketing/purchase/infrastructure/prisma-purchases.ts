import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { PurchaseReader } from "../domain/ports/purchase.reader.js";
import { PurchaseRepository } from "../domain/ports/purchase.repository.js";
import { Purchase, type PurchaseSnapshot } from "../domain/purchase.js";
import { termsColumns } from "../../terms/infrastructure/terms-columns.js";
import { purchaseRowOf, purchaseSnapshotOf } from "./purchase.mapper.js";

@Injectable()
export class PrismaPurchaseRepository extends PurchaseRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  /** `ON CONFLICT DO NOTHING` : l'unicité par sélection refuse sans lever. */
  async add(purchase: Purchase): Promise<boolean> {
    const { count } = await this.prisma.folieEventPurchase.createMany({
      data: [purchaseRowOf(purchase.snapshot())],
      skipDuplicates: true,
    });
    return count === 1;
  }

  async loadForUpdate(purchaseId: string): Promise<Purchase | null> {
    const locked = await this.prisma.$queryRaw<readonly { id: string }[]>`
      SELECT "id" FROM "folie_event"."purchase" WHERE "id" = ${purchaseId} FOR UPDATE`;
    if (locked.length === 0) {
      return null;
    }
    const row = await this.prisma.folieEventPurchase.findUnique({ where: { id: purchaseId } });
    return row === null ? null : Purchase.restore(purchaseSnapshotOf(row));
  }

  /** Les colonnes qui bougent ; le total, le compte et les conditions ne bougent que sans paiement rattaché (`reprice`). */
  async save(purchase: Purchase): Promise<void> {
    const { id, legalEntityId, ...row } = purchase.snapshot();
    await this.prisma.folieEventPurchase.updateMany({
      where: { id, legalEntityId },
      data: {
        totalCents: row.totalCents,
        cardAccount: row.cardAccount,
        cardPaymentId: row.cardPaymentId,
        state: row.state,
        overbooked: row.overbooked,
        paidAt: row.paidAt,
        refundedByHandBy: row.refundedByHandBy,
        refundedByHandAt: row.refundedByHandAt,
        ...termsColumns(row.terms),
      },
    });
  }
}

@Injectable()
export class PrismaPurchaseReader extends PurchaseReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async byId(purchaseId: string): Promise<PurchaseSnapshot | null> {
    const row = await this.prisma.folieEventPurchase.findUnique({ where: { id: purchaseId } });
    return row === null ? null : purchaseSnapshotOf(row);
  }

  async ofSelection(selectionId: string): Promise<PurchaseSnapshot | null> {
    const row = await this.prisma.folieEventPurchase.findUnique({ where: { selectionId } });
    return row === null ? null : purchaseSnapshotOf(row);
  }
}
