import type {
  DayOrderMixRow,
  DayOrderMixView,
  OrderAudienceCounts,
} from '@lfd/backoffice-contracts';

/** Une ligne du tableau J+1, avec ses deux points de comparaison. */
export interface OrderMixTableRow {
  readonly key: string;
  readonly label: string;
  readonly pro: number;
  readonly public: number;
  readonly unknown: number;
  readonly total: number;
  /** Total de la même ligne la veille (J) ; `null` si non lu. */
  readonly dayBefore: number | null;
  /** Total de la même ligne sept jours plus tôt ; `null` si non lu. */
  readonly lastWeek: number | null;
  readonly isTotal: boolean;
}

/** Les jours auxquels on compare le jour affiché. */
export interface OrderMixComparisons {
  readonly dayBefore: DayOrderMixView | null;
  readonly lastWeek: DayOrderMixView | null;
}

const UNNAMED_PICKUP = 'Point sans nom';

function keyOf(row: DayOrderMixRow): string {
  if (row.kind === 'delivery') return 'delivery';
  return row.siteId !== null ? `site:${row.siteId}` : `label:${row.label ?? ''}`;
}

function labelOf(row: DayOrderMixRow): string {
  return row.kind === 'delivery' ? 'Livraison' : `Retrait — ${row.label ?? UNNAMED_PICKUP}`;
}

/**
 * Le total d'une ligne dans un jour de comparaison. Une ligne absente ce
 * jour-là compte 0, pas « inconnu » : la lecture a réussi, personne n'y avait
 * commandé. `null` seulement si le jour n'a pas pu être lu.
 */
function totalsOf(view: DayOrderMixView | null): (key: string) => number | null {
  if (view === null) return () => null;
  const byKey = new Map(view.rows.map((row) => [keyOf(row), row.counts.total]));
  return (key) => (key === 'total' ? view.total.total : (byKey.get(key) ?? 0));
}

function line(
  key: string,
  label: string,
  counts: OrderAudienceCounts,
  compare: OrderMixComparisons,
  isTotal: boolean,
): OrderMixTableRow {
  return {
    key,
    label,
    ...counts,
    dayBefore: totalsOf(compare.dayBefore)(key),
    lastWeek: totalsOf(compare.lastWeek)(key),
    isTotal,
  };
}

/**
 * Le tableau de l'onglet : les lignes du jour, puis le total, chacune
 * rapprochée de la veille (la continuité au jour le jour) et du même jour la
 * semaine d'avant (un mardi contre un mardi), par la même clé — le site,
 * sinon le nom. Un point qui n'a de commandes que dans un jour de comparaison
 * n'apparaît pas : l'onglet parle du jour affiché.
 */
export function orderMixRows(
  view: DayOrderMixView,
  compare: OrderMixComparisons,
): readonly OrderMixTableRow[] {
  return [
    ...view.rows.map((row) => line(keyOf(row), labelOf(row), row.counts, compare, false)),
    line('total', 'Total', view.total, compare, true),
  ];
}

/** `+3`, `−2`, `=` : l'écart de `total` à `reference`, ou `null` sans référence. */
export function deltaLabel(total: number, reference: number | null): string | null {
  if (reference === null) return null;
  const diff = total - reference;
  return diff === 0 ? '=' : diff > 0 ? `+${diff}` : `−${-diff}`;
}
