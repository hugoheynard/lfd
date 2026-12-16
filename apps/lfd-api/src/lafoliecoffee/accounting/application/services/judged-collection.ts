import {
  CollectionFloorMissingError,
  CollectionNotYetOpenError,
} from "../../domain/errors/collection-errors.js";
import { calendarCycleAt } from "../../domain/services/calendar-cycles.js";
import type { CollectionAssemblyReaders } from "../collection-constitution-ports.js";
import { readAssembly, type ReadAssembly } from "../collection-constitution-support.js";

/**
 * **Le jugement du fichier, aujourd'hui** : ce que l'assemblage prélèverait et
 * écarterait, sans verrou ni écriture. Sur le cycle qui court : aucun lot ne
 * l'a encore pris, donc aucun bon n'est tu parce qu'un lot vit déjà.
 *
 * `null` tant que le prélèvement n'est pas en service.
 */
export async function judgedCollection(
  readers: CollectionAssemblyReaders,
  legalEntityId: string,
  at: Date,
): Promise<ReadAssembly | null> {
  try {
    return await readAssembly(readers, null, legalEntityId, at, {
      cycleOf: calendarCycleAt,
      simulateUninvoiced: true,
      lockRows: false,
    });
  } catch (caught) {
    if (
      caught instanceof CollectionNotYetOpenError ||
      caught instanceof CollectionFloorMissingError
    ) {
      return null;
    }
    throw caught;
  }
}
