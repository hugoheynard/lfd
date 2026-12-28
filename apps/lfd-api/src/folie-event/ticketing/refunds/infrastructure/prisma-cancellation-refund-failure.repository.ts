import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { CancellationRefundFailure } from "../domain/cancellation-refund-failure.js";
import { CancellationRefundFailureRepository } from "../domain/ports/cancellation-refund-failure.repository.js";

@Injectable()
export class PrismaCancellationRefundFailureRepository extends CancellationRefundFailureRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async load(
    eventCancellationId: string,
    purchaseId: string,
    legalEntityIds: readonly string[],
  ): Promise<CancellationRefundFailure | null> {
    await this.prisma.$queryRaw`
      SELECT 1 FROM "folie_event"."cancellation_refund_failure"
       WHERE "event_cancellation_id" = ${eventCancellationId} AND "purchase_id" = ${purchaseId}
       FOR UPDATE`;
    const row = await this.prisma.folieEventCancellationRefundFailure.findFirst({
      where: { eventCancellationId, purchaseId, legalEntityId: { in: [...legalEntityIds] } },
    });
    return row === null ? null : CancellationRefundFailure.restore(row);
  }

  async save(failure: CancellationRefundFailure): Promise<void> {
    const { eventCancellationId, purchaseId, ...columns } = failure.snapshot();
    await this.prisma.folieEventCancellationRefundFailure.upsert({
      where: { eventCancellationId_purchaseId: { eventCancellationId, purchaseId } },
      create: { eventCancellationId, purchaseId, ...columns },
      update: {
        failures: columns.failures,
        lastFailedAt: columns.lastFailedAt,
        lastError: columns.lastError,
        setAsideAt: columns.setAsideAt,
        retriedAt: columns.retriedAt,
        retriedBy: columns.retriedBy,
      },
    });
  }
}
