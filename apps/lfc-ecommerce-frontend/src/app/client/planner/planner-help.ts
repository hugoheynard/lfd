import { readLocal, writeLocal } from '../local-store';
import type { PlannerCell } from './planner-grid';

/**
 * **Le mode d'aide** du planificateur : huit étapes numérotées, à numéros
 * fixes (les textes restent stables). Les étapes 4 à 8 se posent dans une
 * commande — la première de la grille où leur zone existe ; une étape sans
 * zone à l'écran ne montre pas sa pastille.
 */

const HELP_KEY = 'planner.help';

/** Le mode d'aide retenu par ce navigateur ; désactivé par défaut. */
export function readHelpOn(): boolean {
  return readLocal(HELP_KEY, (raw) => (typeof raw === 'boolean' ? raw : null)) ?? false;
}

export function writeHelpOn(on: boolean): void {
  writeLocal(HELP_KEY, on);
}

/** Pour chaque étape de commande, ce qui fait exister sa zone dans une carte. */
const CARD_STEPS: readonly {
  readonly step: number;
  readonly shows: (cell: PlannerCell, editable: boolean) => boolean;
}[] = [
  // 4 — l'en-tête qu'on règle : une commande encore écrivable.
  { step: 4, shows: (_cell, editable) => editable },
  // 5 — les articles et leurs − / + : une commande écrivable qui en porte.
  { step: 5, shows: (cell, editable) => editable && cell.lines.length > 0 },
  // 6 — l'heure limite : une commande en brouillon qui porte des articles.
  { step: 6, shows: (cell) => cell.status === 'draft' && cell.lines.length > 0 },
  // 7 — Copier : une commande qui porte des articles.
  { step: 7, shows: (cell) => cell.lines.length > 0 },
  // 8 — les badges : toute commande.
  { step: 8, shows: () => true },
];

/** Les étapes que porte chaque commande (par clé), chacune sur la première carte qui a sa zone. */
export function helpStepsByCard(
  cells: readonly PlannerCell[],
  editable: (cell: PlannerCell) => boolean,
): ReadonlyMap<string, readonly number[]> {
  const byCard = new Map<string, number[]>();
  for (const { step, shows } of CARD_STEPS) {
    const cell = cells.find((candidate) => shows(candidate, editable(candidate)));
    if (cell !== undefined) {
      byCard.set(cell.key, [...(byCard.get(cell.key) ?? []), step]);
    }
  }
  return byCard;
}
