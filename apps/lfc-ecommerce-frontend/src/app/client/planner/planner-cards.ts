import type { FulfillmentWindow } from '@lfd/contracts';
import type { PlannerView } from '@lfd/shop-contracts';

import {
  cellKey,
  cellOfColumn,
  columnsOf,
  isWindowTaken,
  withQuantity,
  routingOfColumn,
  type PlannerCell,
  type PlannerRouting,
} from './planner-grid';

/**
 * **Les piles de commandes**, en fonctions pures (plan
 * `documentation/commandes/planificateur/plan-planificateur-de-commandes.md`,
 * § 6.1 ; décidé par Hugo le 2026-12-06) : chaque jour porte une pile de
 * commandes, chacune avec son mode de service et son heure.
 */

/** Une commande passée en direct, telle que la vue la sert. */
type PlannerDirectOrder = PlannerView['directOrders'][number];

/** La carte, en lecture seule, d'une commande directe. */
export function cellOfDirect(order: PlannerDirectOrder): PlannerCell {
  const { method, deliveryAddress, pickupAddressId, window } = order.routing;
  return {
    key: `${order.day}|!${order.id}`,
    day: order.day,
    window,
    routing: { method, deliveryAddress, pickupAddressId },
    columnId: null,
    version: null,
    status: 'placed',
    lines: order.lines.map((line) => ({ sku: line.sku, quantity: line.quantity })),
    convertsAt: null,
    orderId: order.id,
    refusal: null,
    origin: 'direct',
    directStatus: order.status,
  };
}

/** Le total d'une commande : en centimes HT, en cours, ou indisponible. */
export type CellTotal = number | 'pending' | 'failed';

/** Ce qu'on glisse : un article, et la commande d'où il vient (`null` : des favoris). */
export interface PlannerDrag {
  readonly sku: string;
  readonly from: string | null;
}

/** Le mode et l'heure qu'on donne à une commande. */
export interface PlannerChoice {
  readonly window: FulfillmentWindow;
  readonly routing: PlannerRouting;
}

/** La clé d'une commande neuve, encore sans heure : le jour et un rang local. */
export function draftKey(day: string, rank: number): string {
  return `${day}|#${rank}`;
}

/** Les commandes d'un jour : par heure, puis celles sans heure, dans l'ordre d'ajout. */
export function cardsOfDay(cells: Iterable<PlannerCell>, day: string): readonly PlannerCell[] {
  return [...cells]
    .filter((cell) => cell.day === day)
    .sort((a, b) => {
      if (a.window === null || b.window === null) {
        return a.window === b.window ? a.key.localeCompare(b.key) : a.window === null ? 1 : -1;
      }
      return (
        a.window.end.localeCompare(b.window.end) ||
        (a.window.start ?? '').localeCompare(b.window.start ?? '')
      );
    });
}

/**
 * **Ce que l'écran garde à la relecture** : les colonnes du serveur, puis les
 * commandes encore locales (jamais écrites) qu'il ne connaît pas, puis ce qui
 * attend d'être écrit — le geste du client ne s'efface pas sous une relecture.
 */
export function mergeReceived(
  view: PlannerView,
  current: ReadonlyMap<string, PlannerCell>,
  dirty: ReadonlySet<string>,
): Map<string, PlannerCell> {
  const next = new Map<string, PlannerCell>();
  for (const column of columnsOf(view)) {
    const cell = cellOfColumn(column);
    next.set(cell.key, cell);
  }
  for (const order of view.directOrders) {
    const cell = cellOfDirect(order);
    next.set(cell.key, cell);
  }
  for (const cell of current.values()) {
    if (cell.origin === 'planned' && cell.columnId === null && !next.has(cell.key)) {
      next.set(cell.key, cell);
    }
  }
  for (const key of dirty) {
    const pending = current.get(key);
    if (pending !== undefined) {
      next.set(key, pending);
    }
  }
  return next;
}

/** L'acheminement de la dernière commande en brouillon enregistrée, ou `null`. */
export function latestRouting(view: PlannerView | null): PlannerRouting | null {
  const drafts = view === null ? [] : columnsOf(view).filter((c) => c.status === 'draft');
  const routing = drafts.flatMap((column) => (column.routing === null ? [] : [column.routing]));
  const last = routing.at(-1);
  return last === undefined ? null : routingOfColumn(last);
}

/** La carte remplacée par `to`, sous sa nouvelle clé. */
export function rekeyed(
  cells: ReadonlyMap<string, PlannerCell>,
  from: string,
  to: PlannerCell,
): Map<string, PlannerCell> {
  const next = new Map(cells);
  next.delete(from);
  next.set(to.key, to);
  return next;
}

/** Une commande copiée : ses lignes, son mode et son heure s'ils sont choisis, et son écart. */
export interface PlannerClipboardItem {
  /** La commande copiée : on ne la colle pas sur elle-même. */
  readonly from: string;
  readonly lines: PlannerCell['lines'];
  readonly window: FulfillmentWindow | null;
  readonly routing: PlannerRouting | null;
  /** L'écart en jours depuis le premier jour copié (0 pour celui-ci). */
  readonly offsetDays: number;
}

/**
 * **Le presse-papier de la page** : un ensemble de commandes copiées.
 * « Copier » sur une commande en fait un ensemble d'un élément.
 */
export interface PlannerClipboard {
  readonly items: readonly PlannerClipboardItem[];
}

/** Ce qu'a fait un collage : tout, ou les lignes seules (créneau déjà pris ce jour-là). */
export type PasteOutcome = 'pasted' | 'linesOnly';

/**
 * **Coller une commande copiée sur une autre** : les lignes s'ajoutent (une
 * ligne déjà là additionne sa quantité). Une cible sans mode ni heure prend
 * ceux de la copie, sauf si ce créneau a déjà une commande ce jour-là.
 * Une cible qui a son mode le garde.
 */
export function pasted(
  target: PlannerCell,
  clip: PlannerClipboardItem,
  dayCards: readonly PlannerCell[],
): { readonly cell: PlannerCell; readonly outcome: PasteOutcome } {
  let lines = target.lines;
  for (const line of clip.lines) {
    const current = lines.find((entry) => entry.sku === line.sku)?.quantity ?? 0;
    lines = withQuantity(lines, line.sku, current + line.quantity);
  }
  const adopts = target.routing === null || target.window === null;
  if (!adopts || clip.window === null || clip.routing === null) {
    return { cell: { ...target, lines }, outcome: 'pasted' };
  }
  if (isWindowTaken(dayCards, target.day, clip.window, target.key)) {
    return { cell: { ...target, lines }, outcome: 'linesOnly' };
  }
  return {
    cell: {
      ...target,
      key: cellKey(target.day, clip.window),
      window: clip.window,
      routing: clip.routing,
      lines,
    },
    outcome: 'pasted',
  };
}
