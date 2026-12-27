import type {
  OrderRhythmCell,
  OrderRhythmClient,
  OrderRhythmPeriod,
  OrderRhythmSource,
  OrderRhythmView,
} from '@lfd/backoffice-contracts';
import type { FoldSelectItem, FoldTableSort, FoldViewToggleOption } from 'fold-ng';

/** Une famille d'activité, ou un code NAF : les deux noms du paramètre de la route. */
export interface ActivityChoice {
  readonly kind: 'family' | 'naf';
  readonly key: string;
}

export interface OrderRhythmFilters {
  readonly period: OrderRhythmPeriod;
  readonly source: OrderRhythmSource;
  readonly activity: ActivityChoice | null;
}

const PERIOD_LABELS: Readonly<Record<OrderRhythmPeriod, string>> = {
  '90': '3 mois',
  '180': '6 mois',
  '365': '12 mois',
};
const SOURCE_LABELS: Readonly<Record<OrderRhythmSource, string>> = {
  client: 'Par le client',
  all: 'Avec la saisie de l’équipe',
};

/** Les valeurs, écrites ici sous leur type : le `Record` au-dessus les tient complètes. */
const PERIODS: readonly OrderRhythmPeriod[] = ['90', '180', '365'];
const SOURCES: readonly OrderRhythmSource[] = ['client', 'all'];

export const PERIOD_OPTIONS: readonly FoldViewToggleOption[] = PERIODS.map((value) => ({
  value,
  label: PERIOD_LABELS[value],
}));
export const SOURCE_OPTIONS: readonly FoldViewToggleOption[] = SOURCES.map((value) => ({
  value,
  label: SOURCE_LABELS[value],
}));

export function periodOf(value: string): OrderRhythmPeriod | null {
  return PERIODS.find((period) => period === value) ?? null;
}
export function sourceOf(value: string): OrderRhythmSource | null {
  return SOURCES.find((source) => source === value) ?? null;
}

export const ALL_ACTIVITIES = 'all';

/** Les familles, puis les codes NAF ; une famille sans client sur la période n'y est pas. */
export function activityOptions(view: OrderRhythmView | null): readonly FoldSelectItem<string>[] {
  const option =
    (kind: ActivityChoice['kind'], prefix: string) =>
    (choice: { key: string; label: string; clients: number }): FoldSelectItem<string> => ({
      value: `${kind}:${choice.key}`,
      label: `${prefix}${choice.label} · ${choice.clients}`,
    });
  return [
    { value: ALL_ACTIVITIES, label: 'Toutes' },
    ...(view?.families ?? []).filter((family) => family.clients > 0).map(option('family', '')),
    ...(view?.nafCodes ?? []).map(option('naf', 'NAF ')),
  ];
}

export function activityOf(value: string): ActivityChoice | null {
  const [kind, ...key] = value.split(':');
  return kind === 'family' || kind === 'naf' ? { kind, key: key.join(':') } : null;
}

export function activityValue(choice: ActivityChoice | null): string {
  return choice === null ? ALL_ACTIVITIES : `${choice.kind}:${choice.key}`;
}

const WEEKDAYS = [
  { short: 'Lun', long: 'lundi' },
  { short: 'Mar', long: 'mardi' },
  { short: 'Mer', long: 'mercredi' },
  { short: 'Jeu', long: 'jeudi' },
  { short: 'Ven', long: 'vendredi' },
  { short: 'Sam', long: 'samedi' },
  { short: 'Dim', long: 'dimanche' },
] as const;

/** Combien de teintes sous la plus foncée : assez pour lire un pic, pas pour lire un compte. */
export const HEAT_LEVELS = 5;

export interface HeatCell {
  readonly hour: number;
  readonly orders: number;
  /** 0 = aucune commande, puis 1 à `HEAT_LEVELS`. */
  readonly level: number;
  readonly label: string;
}
export interface HeatRow {
  readonly day: string;
  readonly cells: readonly HeatCell[];
}
export interface HeatGrid {
  readonly hours: readonly number[];
  readonly rows: readonly HeatRow[];
  readonly peak: HeatCell | null;
}

const HOURS: readonly number[] = Array.from({ length: 24 }, (_, hour) => hour);

/** Toujours sept jours et 24 heures : l'axe ne bouge pas d'un filtre à l'autre. */
export function heatGrid(cells: readonly OrderRhythmCell[]): HeatGrid {
  const max = Math.max(1, ...cells.map((cell) => cell.orders));
  const counts = new Map(cells.map((cell) => [`${cell.weekday}-${cell.hour}`, cell.orders]));
  const rows = WEEKDAYS.map(({ short, long }, index) => ({
    day: short,
    cells: HOURS.map((hour): HeatCell => {
      const orders = counts.get(`${index + 1}-${hour}`) ?? 0;
      return {
        hour,
        orders,
        level: Math.ceil((orders / max) * HEAT_LEVELS),
        label: `${long}, ${hour} h à ${hour + 1} h : ${ordersLabel(orders)}`,
      };
    }),
  }));
  const peak = rows.flatMap((row) => row.cells).find((cell) => cell.orders === max) ?? null;
  return { hours: HOURS, rows, peak };
}

export function ordersLabel(orders: number): string {
  if (orders === 0) return 'aucune commande';
  return `${orders} commande${orders > 1 ? 's' : ''}`;
}

/** « mar, ven » ; sans score, on ne lui prête pas d'habitude. */
export function habitLabel(client: OrderRhythmClient): string {
  if (client.score === null) return 'Pas assez de recul';
  return client.habitDays.map((day) => WEEKDAYS[day - 1]?.short.toLowerCase() ?? '').join(', ');
}

export type ClientSortKey = 'name' | 'score' | 'orders' | 'lastOrderDay';

/** Un client sans score reste en bas dans les deux sens : ce n'est pas un zéro. */
export function sortedClients(
  clients: readonly OrderRhythmClient[],
  sort: FoldTableSort,
): readonly OrderRhythmClient[] {
  const sign = sort.dir === 'asc' ? 1 : -1;
  return [...clients].sort((a, b) => {
    if (sort.key === 'score' && (a.score === null || b.score === null)) {
      return Number(a.score === null) - Number(b.score === null);
    }
    return sign * compare(a, b, sort.key) || a.name.localeCompare(b.name, 'fr');
  });
}

function compare(a: OrderRhythmClient, b: OrderRhythmClient, key: string): number {
  switch (key) {
    case 'score':
      return (a.score ?? 0) - (b.score ?? 0);
    case 'orders':
      return a.orders - b.orders;
    case 'lastOrderDay':
      return a.lastOrderDay.localeCompare(b.lastOrderDay);
    default:
      return a.name.localeCompare(b.name, 'fr');
  }
}
