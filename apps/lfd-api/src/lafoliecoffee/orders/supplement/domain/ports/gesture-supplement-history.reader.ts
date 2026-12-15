import type { GestureSupplement } from "./gesture-supplements.reader.js";

/** Un complément « geste commercial », qu'il porte encore ses articles ou non. */
export interface PastGestureSupplement extends GestureSupplement {
  /** L'instant où il a été ramené sur le bon de son origine ; `null` s'il porte encore ses articles. */
  readonly movedToNoteAt: Date | null;
}

/**
 * Port de **lecture** des compléments « geste commercial » que ces commandes
 * d'origine ont eus, par ordre d'écriture, **ramenés compris** : la fiche de
 * l'équipe raconte où étaient les articles du temps d'une correction
 * remplacée. Une seule lecture par lot. À part de `GestureSupplementsReader`,
 * qui dit ce qui vaut maintenant (ISP).
 */
export abstract class GestureSupplementHistoryReader {
  abstract historyOf(originOrderIds: readonly string[]): Promise<readonly PastGestureSupplement[]>;
}
