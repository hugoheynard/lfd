import type { CollectionBatch } from "../domain/entities/collection-batch.js";
import type { CollectionNoticeStatus } from "../domain/entities/collection-notice.js";
import type { BatchNoticeStatesReader } from "../domain/ports/batch-notice-states.reader.js";
import type { CancelledOrdersReader } from "../domain/ports/cancelled-orders.reader.js";
import type { CollectionBatchRepository } from "../domain/ports/collection-batch.repository.js";
import type { MandateRecheckReader } from "../domain/ports/mandate-recheck.reader.js";
import type { OrderCollectionRepository } from "../domain/ports/order-collection.repository.js";
import { depositRecheckProblems } from "../domain/services/deposit-recheck.js";

/** Ce que le dépôt d'un lot relit et écrit. */
export interface BatchDepositPorts {
  readonly batches: CollectionBatchRepository;
  readonly orders: OrderCollectionRepository;
  readonly mandates: MandateRecheckReader;
  readonly cancelled: CancelledOrdersReader;
  readonly notices: BatchNoticeStatesReader;
}

/**
 * Le dépôt d'un lot DÉJÀ verrouillé et chargé : le monde relu, la transition
 * de l'agrégat, ses commandes prélevées. Commun à « J'ai déposé le fichier » et
 * au téléchargement qui vaut envoi : deux relectures écrites à part finiraient
 * par ne plus refuser la même chose.
 *
 * @param transition la méthode de l'agrégat, qui refuse ou passe le lot déposé.
 */
export async function depositLockedBatch(
  ports: BatchDepositPorts,
  batch: CollectionBatch,
  at: Date,
  transition: (
    problems: readonly string[],
    notices: ReadonlyMap<number, CollectionNoticeStatus>,
  ) => void,
): Promise<void> {
  transition(await recheck(ports, batch), await ports.notices.ofBatch(batch.id));
  const collected = await ports.orders.ofBatch(batch.id);
  for (const order of collected) {
    order.collect(at);
  }
  await ports.batches.save(batch);
  await ports.orders.saveAll(collected);
}

/** Ce qui a changé depuis la constitution — le monde relu, jugé par le domaine. */
async function recheck(
  ports: Pick<BatchDepositPorts, "mandates" | "cancelled">,
  { lines }: CollectionBatch,
): Promise<readonly string[]> {
  const mandates = await ports.mandates.currentOf(lines.map((line) => line.mandateId));
  const cancelled = await ports.cancelled.cancelledAmong(lines.flatMap((line) => line.orderIds));
  return depositRecheckProblems(lines, mandates, cancelled);
}
