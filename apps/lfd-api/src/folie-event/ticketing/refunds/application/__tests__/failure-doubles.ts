import { CancellationRefundFailure } from "../../domain/cancellation-refund-failure.js";
import { CancellationRefundFailureRepository } from "../../domain/ports/cancellation-refund-failure.repository.js";

/** Les échecs en mémoire, par (annulation, commande), le mur dans la lecture. */
export class Failures extends CancellationRefundFailureRepository {
  readonly rows = new Map<string, CancellationRefundFailure>();

  load(
    eventCancellationId: string,
    purchaseId: string,
    walls: readonly string[],
  ): Promise<CancellationRefundFailure | null> {
    const found = this.rows.get(`${eventCancellationId}:${purchaseId}`);
    const visible = found !== undefined && walls.includes(found.snapshot().legalEntityId);
    return Promise.resolve(visible ? CancellationRefundFailure.restore(found.snapshot()) : null);
  }

  save(failure: CancellationRefundFailure): Promise<void> {
    const { eventCancellationId, purchaseId } = failure.snapshot();
    this.rows.set(`${eventCancellationId}:${purchaseId}`, failure);
    return Promise.resolve();
  }
}
