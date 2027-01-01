import {
  CollectionFloorMissingError,
  CollectionNotYetOpenError,
} from "../domain/errors/collection-errors.js";
import { calendarCycleAt, calendarCycleToConstitute } from "../domain/services/calendar-cycles.js";
import { closureDayOf } from "../domain/services/collection-procedure-id.js";
import type { CollectionAssemblyReaders } from "./collection-constitution-ports.js";
import { readAssembly, type AssemblyMode } from "./collection-constitution-support.js";

/**
 * Les commandes candidates des clôtures SANS lot de la table des procédures
 * (colonne « Commandes », Hugo 2026-10-24) — par le chemin de la
 * constitution et de l'aperçu (`readAssembly`), jamais par une règle recopiée.
 *
 * Deux assemblages au plus, quel que soit le nombre de lignes :
 *
 * - la clôture à préparer, comme la constitution la prendrait (dernier cycle
 *   clos, sans simuler de facture) — lue seulement si elle est à préparer ;
 * - la prochaine clôture du calendrier, comme l'aperçu la montre (cycle qui
 *   court, factures simulées).
 *
 * Ce qui n'en a pas reste absent (« — ») : une manquée n'a pas de candidates
 * propres — ses commandes entrent dans le lot de la dernière clôture
 * (`missedRow`) —, et une clôture à venir plus lointaine que la prochaine
 * n'est assemblée par rien.
 */
export function candidateCountsOf(counted: readonly (ClosureCount | null)[]): CandidateCounts {
  const known = counted.filter((entry) => entry !== null);
  return {
    orders: new Map(known.map((entry) => [entry.closureDay, entry.orders])),
    manualInvoices: new Map(known.map((entry) => [entry.closureDay, entry.manualInvoices])),
  };
}

/** La clôture à préparer, comme la constitution la prendrait. */
export function countToPrepare(
  readers: CollectionAssemblyReaders,
  legalEntityId: string,
  now: Date,
): Promise<ClosureCount | null> {
  return countAt(readers, legalEntityId, now, TO_PREPARE);
}

/** La prochaine clôture, comme l'aperçu la montre. Ne dépend de rien : elle se lit d'emblée. */
export function countRunning(
  readers: CollectionAssemblyReaders,
  legalEntityId: string,
  now: Date,
): Promise<ClosureCount | null> {
  return countAt(readers, legalEntityId, now, RUNNING);
}

/** Par jour de clôture ; une clôture que rien n'assemble en est absente. */
export interface CandidateCounts {
  readonly orders: ReadonlyMap<string, number>;
  /** Les factures libres : à elles seules, elles font un fichier à déposer. */
  readonly manualInvoices: ReadonlyMap<string, number>;
}

export interface ClosureCount {
  readonly closureDay: string;
  readonly orders: number;
  readonly manualInvoices: number;
}

/** Ce que la constitution prendrait — sans verrou : une lecture ne verrouille rien. */
const TO_PREPARE: AssemblyMode = {
  cycleOf: calendarCycleToConstitute,
  simulateUninvoiced: false,
  lockRows: false,
};

/** Ce que l'aperçu montre (`GetCollectionPreviewHandler`). */
const RUNNING: AssemblyMode = {
  cycleOf: calendarCycleAt,
  simulateUninvoiced: true,
  lockRows: false,
};

async function countAt(
  readers: CollectionAssemblyReaders,
  legalEntityId: string,
  now: Date,
  mode: AssemblyMode,
): Promise<ClosureCount | null> {
  try {
    const read = await readAssembly(readers, null, legalEntityId, now, mode);
    const debits = [...read.assembly.debits.values()].flat();
    return {
      closureDay: closureDayOf(read.cycle.closesAt),
      orders: debits.reduce((sum, debit) => sum + debit.orders.length, 0),
      manualInvoices: debits.reduce((sum, debit) => sum + debit.manualInvoices.count, 0),
    };
  } catch (caught) {
    // Pas de plancher, ou cycle d'avant la mise en service : rien n'est
    // prélevable, la colonne dit « — ». Le détail de la procédure, lui,
    // nomme le refus.
    if (
      caught instanceof CollectionNotYetOpenError ||
      caught instanceof CollectionFloorMissingError
    ) {
      return null;
    }
    throw caught;
  }
}
