import { weekLabel } from "../../../shared/domain/iso-week.js";

const PERMILLE = 1_000;

/** Des pièces d'un SKU sur une semaine, par son lundi. */
export interface WeekPieces {
  readonly sku: string;
  readonly monday: string;
  readonly pieces: number;
}

/** Une semaine de la saison ; le reçu et le vendu sont cumulés jusqu'à elle comprise. */
export interface SellThroughWeek {
  readonly monday: string;
  /** `2026-W53`. */
  readonly label: string;
  /** Vendues cette semaine-là. */
  readonly sold: number;
  readonly soldToDate: number;
  readonly receivedToDate: number;
  /** Vendu ÷ reçu, en millièmes ; `null` : rien n'est reçu. Au-delà de 1000, on a vendu du stock d'avant. */
  readonly permille: number | null;
}

export interface SellThrough {
  readonly sold: number;
  readonly received: number;
  readonly permille: number | null;
  readonly weeks: readonly SellThroughWeek[];
}

/**
 * **L'écoulement** (`plan-stock.md`, § 10.3 bis) de quelques SKU : la part
 * vendue de ce qui a été reçu, semaine après semaine. Le reçu compte depuis le
 * début des achats, donc avant la première semaine de vente.
 *
 * @param mondays les semaines de la saison déjà commencées.
 */
export function sellThrough(
  skus: ReadonlySet<string>,
  mondays: readonly string[],
  sold: readonly WeekPieces[],
  received: readonly WeekPieces[],
): SellThrough {
  const soldByWeek = byWeek(skus, sold);
  const receivedByWeek = byWeek(skus, received);
  const first = mondays[0] ?? "";
  let soldToDate = 0;
  let receivedToDate = sumBefore(receivedByWeek, first);
  const weeks = mondays.map((monday): SellThroughWeek => {
    const pieces = soldByWeek.get(monday) ?? 0;
    soldToDate += pieces;
    receivedToDate += receivedByWeek.get(monday) ?? 0;
    return {
      ...{ monday, label: weekLabel(monday), sold: pieces, soldToDate, receivedToDate },
      permille: ratio(soldToDate, receivedToDate),
    };
  });
  const total = mondays.length === 0 ? sumBefore(receivedByWeek, null) : receivedToDate;
  return { sold: soldToDate, received: total, permille: ratio(soldToDate, total), weeks };
}

function byWeek(
  skus: ReadonlySet<string>,
  rows: readonly WeekPieces[],
): ReadonlyMap<string, number> {
  const weeks = new Map<string, number>();
  for (const { sku, monday, pieces } of rows) {
    if (skus.has(sku)) {
      weeks.set(monday, (weeks.get(monday) ?? 0) + pieces);
    }
  }
  return weeks;
}

/** @param monday exclu ; `null` : tout. */
function sumBefore(weeks: ReadonlyMap<string, number>, monday: string | null): number {
  return [...weeks]
    .filter(([week]) => monday === null || week < monday)
    .reduce((sum, [, pieces]) => sum + pieces, 0);
}

function ratio(sold: number, received: number): number | null {
  return received === 0 ? null : Math.round((sold * PERMILLE) / received);
}
