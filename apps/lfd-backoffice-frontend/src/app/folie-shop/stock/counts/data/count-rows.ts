import type {
  FolieShopStockCountLineView,
  FolieShopStockCountView,
} from '@lfd/backoffice-contracts';

import { piecesLabel } from '../../../purchasing/data/order-words';
import { articleName } from '../../data/article-name';
import { namedList } from '../../receiving/data/named-list';
import type { QueuedReading } from '../../scan/data/scan-reading';

/** L'adresse où une lecture a été faite. */
export function binOf(reading: QueuedReading): string {
  return reading.context['binId'] ?? '';
}

export type CountLineState = 'todo' | 'recount' | 'counted';

/** Un article à une adresse : ce que le serveur a compté, et ce qui attend sur ce poste. */
export interface CountRow {
  readonly key: string;
  readonly binId: string;
  readonly binCode: string;
  readonly sku: string;
  readonly name: string;
  readonly expected: number;
  readonly counted: number | null;
  readonly gap: number | null;
  readonly state: CountLineState;
  /** Le stock a bougé depuis une lecture faite sans réseau. */
  readonly readOffline: boolean;
  readonly waiting: number;
}

export function lineKey({ binId, sku }: Pick<CountRow, 'binId' | 'sku'>): string {
  return `${binId}/${sku}`;
}

function stateOf({ counted, toRecount }: FolieShopStockCountLineView): CountLineState {
  if (toRecount) {
    return 'recount';
  }
  return counted === null ? 'todo' : 'counted';
}

/**
 * Les lignes dans l'ordre où on les parcourt : par adresse, puis par
 * référence. Une lecture en attente ne va à sa ligne que si elle porte son
 * SKU : un GTIN n'est reconnu qu'au serveur.
 */
export function countRows(
  { lines }: FolieShopStockCountView,
  waiting: readonly QueuedReading[],
): readonly CountRow[] {
  const held = new Map<string, number>();
  for (const reading of waiting) {
    const key = lineKey({ binId: binOf(reading), sku: reading.code });
    held.set(key, (held.get(key) ?? 0) + 1);
  }
  return lines
    .map((line) => ({
      key: lineKey(line),
      binId: line.binId,
      binCode: line.binCode,
      sku: line.sku,
      name: articleName(line.article),
      expected: line.expected,
      counted: line.counted,
      gap: line.gap,
      state: stateOf(line),
      readOffline: line.recountReason === 'moved_since_reading',
      waiting: held.get(lineKey(line)) ?? 0,
    }))
    .sort((a, b) => a.binCode.localeCompare(b.binCode, 'fr') || a.sku.localeCompare(b.sku, 'fr'));
}

/** Les lectures en attente qui n'ont pas encore de ligne à l'écran. */
export function unplacedReadings(
  { lines }: FolieShopStockCountView,
  waiting: readonly QueuedReading[],
): number {
  const known = new Set(lines.map(lineKey));
  return waiting.filter(
    (reading) => !known.has(lineKey({ binId: binOf(reading), sku: reading.code })),
  ).length;
}

export interface CountTotals {
  readonly lines: number;
  readonly counted: number;
  readonly uncounted: number;
  /** Les pièces que le stock croit aux lignes pas comptées. */
  readonly uncountedPieces: number;
  readonly added: number;
  readonly removed: number;
}

export function countTotals({ lines }: FolieShopStockCountView): CountTotals {
  const todo = lines.filter(({ counted }) => counted === null);
  const gaps = lines.map(({ gap }) => gap ?? 0);
  return {
    lines: lines.length,
    counted: lines.length - todo.length,
    uncounted: todo.length,
    uncountedPieces: todo.reduce((sum, { expected }) => sum + expected, 0),
    added: gaps.reduce((sum, gap) => sum + Math.max(gap, 0), 0),
    removed: gaps.reduce((sum, gap) => sum + Math.max(-gap, 0), 0),
  };
}

/**
 * Ce qui retient la fin, dans les mots de l'écran. Les lignes pas comptées
 * n'y sont pas : on peut finir en disant que le reste est absent.
 */
export function finishBlockers(
  { lines, setAside }: FolieShopStockCountView,
  queue: string | null,
): readonly string[] {
  const moved = lines.filter(({ toRecount }) => toRecount);
  const count = setAside.length;
  return [
    ...(queue === null ? [] : [queue]),
    ...(count === 0
      ? []
      : [
          `${String(count)} ${count > 1 ? 'codes mis' : 'code mis'} de côté : comptez les pièces à la main, puis écartez chaque lecture.`,
        ]),
    ...(moved.length === 0
      ? []
      : [
          `Du stock a bougé pendant le comptage : ${namedList(moved.map(({ sku, binCode }) => `${sku} (${binCode})`))}. Remettez ces lignes à zéro, puis recomptez-les.`,
        ]),
  ];
}

/** « 4 lignes, soit 12 pièces attendues ». */
export function uncountedLabel({ uncounted, uncountedPieces }: CountTotals): string {
  return `${String(uncounted)} ${uncounted > 1 ? 'lignes' : 'ligne'}, ${piecesLabel(uncountedPieces)} ${uncountedPieces > 1 ? 'attendues' : 'attendue'}`;
}
