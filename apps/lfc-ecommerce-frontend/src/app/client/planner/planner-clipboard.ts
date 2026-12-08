import type { PlannedLineCheckView } from '@lfd/shop-contracts';

import { cardsOfDay, draftKey, type PlannerClipboard } from './planner-cards';
import {
  cellKey,
  dayRefusalOf,
  draftCell,
  isWindowTaken,
  shiftDay,
  type PlannerCell,
} from './planner-grid';

/**
 * **Copier un ensemble, coller à partir d'un jour**, en fonctions pures (plan
 * `documentation/commandes/planificateur/plan-planificateur-de-commandes.md`,
 * § 6.1 ; décidé par Hugo le 2026-12-06).
 */

/** Le nombre de jours entre deux jours `AAAA-MM-JJ`, comptés en UTC. */
function daysBetween(from: string, to: string): number {
  const ms = Date.parse(`${to}T12:00:00.000Z`) - Date.parse(`${from}T12:00:00.000Z`);
  return Math.round(ms / 86_400_000);
}

/**
 * L'ensemble copié depuis ces commandes : seules les garnies comptent, et
 * chacune garde son écart depuis le premier jour copié. `null` : rien à copier.
 */
export function clipboardOf(cells: readonly PlannerCell[]): PlannerClipboard | null {
  const filled = cells.filter((cell) => cell.lines.length > 0);
  const first = filled.map((cell) => cell.day).sort()[0];
  if (first === undefined) {
    return null;
  }
  const ordered = [...filled].sort((a, b) => a.day.localeCompare(b.day));
  return {
    items: ordered.map((cell) => ({
      from: cell.key,
      lines: cell.lines,
      window: cell.window,
      routing: cell.routing,
      offsetDays: daysBetween(first, cell.day),
    })),
  };
}

/** Ce que le collage doit savoir de la grille. */
export interface PasteSetContext {
  /** Les commandes déjà tenues : aucune n'est écrasée, leurs créneaux sont pris. */
  readonly cells: readonly PlannerCell[];
  readonly checks: readonly PlannedLineCheckView[];
  /** Le jour visé accepte-t-il une commande ? Dans la période, ni passé, ni fermé. */
  readonly accepts: (day: string) => boolean;
  /** Le rang de la dernière commande sans heure créée : les nouvelles suivent. */
  readonly rank: number;
}

/** Ce qu'a fait le collage d'un ensemble. */
export interface PasteSetResult {
  /** Les nouvelles commandes, déjà garnies. */
  readonly cards: readonly PlannerCell[];
  /** Les commandes de l'ensemble qui n'ont pas trouvé de jour (passé, fermé, hors période). */
  readonly skippedOrders: number;
  /** Les lignes retirées parce que l'article est fermé ce jour-là. */
  readonly skippedLines: number;
  /** Le dernier rang utilisé. */
  readonly rank: number;
}

/**
 * **Colle l'ensemble à partir de `anchor`** : le premier jour copié tombe sur
 * `anchor`, les autres gardent leur écart. Chaque élément devient une
 * NOUVELLE commande ; elle garde le mode et l'heure copiés si ce créneau est
 * libre ce jour-là, sinon elle reste sans choix. Une ligne que les
 * vérifications servies ferment ce jour-là est sautée ; une commande sans
 * ligne restante, ou sur un jour qui n'accepte rien, l'est aussi.
 */
export function pasteSet(
  clip: PlannerClipboard,
  anchor: string,
  context: PasteSetContext,
): PasteSetResult {
  const cards: PlannerCell[] = [];
  let skippedOrders = 0;
  let skippedLines = 0;
  let rank = context.rank;
  for (const item of clip.items) {
    const day = shiftDay(anchor, item.offsetDays);
    if (!context.accepts(day)) {
      skippedOrders += 1;
      continue;
    }
    const lines = item.lines.filter((line) => dayRefusalOf(context.checks, line.sku, day) === null);
    skippedLines += item.lines.length - lines.length;
    if (lines.length === 0) {
      skippedOrders += 1;
      continue;
    }
    const dayCards = cardsOfDay([...context.cells, ...cards], day);
    const keeps =
      item.window !== null &&
      item.routing !== null &&
      !isWindowTaken(dayCards, day, item.window, null);
    if (keeps && item.window !== null) {
      cards.push({
        ...draftCell(cellKey(day, item.window), day, item.window, item.routing),
        lines,
      });
    } else {
      rank += 1;
      cards.push({ ...draftCell(draftKey(day, rank), day, null, null), lines });
    }
  }
  return { cards, skippedOrders, skippedLines, rank };
}
