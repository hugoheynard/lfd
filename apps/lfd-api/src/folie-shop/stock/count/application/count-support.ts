import type { JournalFactType } from "@lfd/backoffice-contracts/journal-facts";

import type { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import type { Journal } from "../../../../platform/journal/journal.js";
import type { StockLocation } from "../../location/domain/entities/stock-location.js";
import type { ReleasedHolder } from "../../surplus/application/surplus-reservations.js";
import { COUNT_SUBJECT } from "../domain/count-facts.js";
import type { StockCount } from "../domain/entities/stock-count.js";
import { StockCountNotFoundError } from "../domain/errors/count-errors.js";
import type { StockCountRepository } from "../domain/ports/stock-count.repository.js";

/** Un inventaire porte tout un entrepôt : la transaction grandit avec lui. */
export const COUNT_TIMEOUT_MS = 30_000;

type Detail = Readonly<Record<string, unknown>>;

/** Les ports d'un geste qui charge, mute et enregistre un inventaire. */
export interface CountGesturePorts {
  readonly counts: StockCountRepository;
  readonly journal: Journal;
  readonly uow: UnitOfWork;
}

/** L'inventaire sous son verrou, ou 404. */
export async function requireCount(counts: StockCountRepository, id: string): Promise<StockCount> {
  const count = await counts.load(id);
  if (count === null) {
    throw new StockCountNotFoundError(id);
  }
  return count;
}

/** Enregistre l'inventaire et inscrit le fait du geste, cité par son numéro. */
export async function saveCount(
  ports: Pick<CountGesturePorts, "counts" | "journal">,
  count: StockCount,
  type: JournalFactType,
  detail: Detail = {},
): Promise<void> {
  await ports.counts.save(count);
  await ports.journal.append({
    type,
    subjectType: COUNT_SUBJECT,
    subjectId: count.id,
    payload: { subjectLabel: count.reference, ...detail },
  });
}

/**
 * Le cycle d'un geste : charger sous verrou, muter par une méthode de
 * l'agrégat, enregistrer et journaliser dans une transaction.
 *
 * @param mutate rend le fait et son détail, ou `null` si rien ne change.
 */
export async function mutateCount(
  ports: CountGesturePorts,
  countId: string,
  mutate: (
    count: StockCount,
  ) => Promise<{ readonly type: JournalFactType; readonly detail?: Detail } | null>,
): Promise<void> {
  await ports.uow.run(
    async () => {
      const count = await requireCount(ports.counts, countId);
      const fact = await mutate(count);
      if (fact !== null) {
        await saveCount(ports, count, fact.type, fact.detail);
      }
    },
    { timeoutMs: COUNT_TIMEOUT_MS },
  );
}

/** Ce que le journal dit d'un inventaire validé : des pièces, jamais un montant. */
export function settledDetail(count: StockCount, released: readonly ReleasedHolder[]): Detail {
  const { gaps } = count;
  const pieces = (sign: 1 | -1): number =>
    gaps.reduce((sum, { delta }) => sum + Math.max(delta * sign, 0), 0);
  return {
    gapLines: gaps.length,
    addedPieces: pieces(1),
    removedPieces: pieces(-1),
    released: released.map(({ type, id, name }) => ({
      holderType: type,
      holderId: id,
      holderName: name,
    })),
  };
}

/** Le code d'une adresse en service de l'emplacement compté. @throws {StockBinNotFoundError} */
export function binCodeIn(location: StockLocation, binId: string): string {
  location.assertHolds(binId, null);
  return location.bins.find((bin) => bin.id === binId)?.code ?? binId;
}
