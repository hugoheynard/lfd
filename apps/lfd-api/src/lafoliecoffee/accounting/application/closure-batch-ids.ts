import type { ClosureBatchesReader } from "../domain/ports/closure-batches.reader.js";

/**
 * Les lots d'une clôture préparés et pas encore envoyés, par identifiant : c'est
 * l'ordre dans lequel on les verrouille.
 */
export async function constitutedBatchIds(
  closures: ClosureBatchesReader,
  legalEntityId: string,
  closesAt: Date,
): Promise<readonly string[]> {
  const read = await closures.ofClosures(legalEntityId, [closesAt]);
  return read
    .filter(({ batch }) => batch.status === "constituted")
    .map(({ batch }) => batch.batchId)
    .sort();
}
