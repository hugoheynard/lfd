import { addDays } from "@lfd/contracts";
import type {
  OrderRhythmActivity,
  OrderRhythmCell,
  OrderRhythmClient,
  OrderRhythmQuery,
  OrderRhythmView,
} from "@lfd/backoffice-contracts";

import type { ActivityFamilyCatalog } from "../../../activity-families/index.js";
import type { DaySpan } from "../revenue/revenue-periods.js";
import { regularityOf, weekdayOf } from "./regularity.js";

/** Les commandes d'une société, un jour, à une heure de Paris. */
export interface PlacementTally {
  readonly companyId: string;
  readonly name: string;
  readonly nafCode: string;
  readonly day: string;
  readonly hour: number;
  readonly orders: number;
}

/** `5610A`, `56.10a` et `56.10A` sont le même code : la base porte les trois. */
function nafKey(raw: string): string {
  return raw.replace(/[\s.]/gu, "").toUpperCase();
}

/** `56.10A` ; un code incomplet reste tel quel. */
function nafLabel(key: string): string {
  return key.length > 2 ? `${key.slice(0, 2)}.${key.slice(2)}` : key;
}

/**
 * **Quand les clients commandent, et qui est régulier** (pur). Les filtres
 * d'activité se comptent sur tous les clients ; la grille et la liste, sur ceux
 * que le filtre retient.
 */
export function orderRhythmOf(
  query: OrderRhythmQuery,
  span: DaySpan,
  tallies: readonly PlacementTally[],
  catalog: ActivityFamilyCatalog,
): OrderRhythmView {
  const naf = query.naf === undefined ? undefined : nafKey(query.naf);
  const kept = tallies.filter(
    (tally) =>
      (query.family === undefined || catalog.familyOf(tally.nafCode) === query.family) &&
      (naf === undefined || nafKey(tally.nafCode) === naf),
  );
  return {
    period: query.period,
    source: query.source,
    span,
    orders: kept.reduce((sum, tally) => sum + tally.orders, 0),
    cells: cellsOf(kept),
    families: familiesOf(tallies, catalog),
    nafCodes: nafCodesOf(tallies),
    clients: clientsOf(kept, addDays(span.to, -1)),
  };
}

function cellsOf(tallies: readonly PlacementTally[]): readonly OrderRhythmCell[] {
  const cells = new Map<string, OrderRhythmCell>();
  for (const { day, hour, orders } of tallies) {
    const weekday = weekdayOf(day);
    const key = `${weekday}-${hour}`;
    cells.set(key, { weekday, hour, orders: (cells.get(key)?.orders ?? 0) + orders });
  }
  return [...cells.values()].sort((a, b) => a.weekday - b.weekday || a.hour - b.hour);
}

/** Combien de sociétés distinctes par clé. */
function clientsBy(
  tallies: readonly PlacementTally[],
  keyOf: (tally: PlacementTally) => string,
): ReadonlyMap<string, number> {
  const companies = new Map<string, Set<string>>();
  for (const tally of tallies) {
    const key = keyOf(tally);
    companies.set(key, (companies.get(key) ?? new Set()).add(tally.companyId));
  }
  return new Map([...companies].map(([key, ids]) => [key, ids.size]));
}

function familiesOf(
  tallies: readonly PlacementTally[],
  catalog: ActivityFamilyCatalog,
): readonly OrderRhythmActivity[] {
  const counts = clientsBy(tallies, (tally) => catalog.familyOf(tally.nafCode));
  return catalog
    .cells()
    .map((cell) => ({ key: cell.key, label: cell.label, clients: counts.get(cell.key) ?? 0 }));
}

function nafCodesOf(tallies: readonly PlacementTally[]): readonly OrderRhythmActivity[] {
  return [...clientsBy(tallies, (tally) => nafKey(tally.nafCode))]
    .filter(([key]) => key !== "")
    .map(([key, clients]) => ({ key, label: nafLabel(key), clients }))
    .sort((a, b) => a.key.localeCompare(b.key));
}

function clientsOf(
  tallies: readonly PlacementTally[],
  until: string,
): readonly OrderRhythmClient[] {
  const byCompany = new Map<string, PlacementTally[]>();
  for (const tally of tallies) {
    const known = byCompany.get(tally.companyId);
    if (known === undefined) byCompany.set(tally.companyId, [tally]);
    else known.push(tally);
  }
  return [...byCompany.values()]
    .flatMap((own) => {
      const [first] = own;
      if (first === undefined) return [];
      const days = own.map((tally) => tally.day).sort();
      const regularity = regularityOf(days, until);
      return [
        {
          companyId: first.companyId,
          name: first.name,
          nafCode: nafLabel(nafKey(first.nafCode)),
          orders: own.reduce((sum, tally) => sum + tally.orders, 0),
          score: regularity?.score ?? null,
          habitDays: regularity?.habitDays ?? [],
          usualHour: medianHour(own),
          lastOrderDay: days.at(-1) ?? first.day,
        },
      ];
    })
    .sort(
      (a, b) =>
        (b.score ?? -1) - (a.score ?? -1) ||
        b.orders - a.orders ||
        a.name.localeCompare(b.name, "fr"),
    );
}

/** La médiane : une commande passée à 3 h du matin ne déplace pas l'habitude. */
function medianHour(tallies: readonly PlacementTally[]): number {
  const hours = tallies
    .flatMap((tally) => Array.from({ length: tally.orders }, () => tally.hour))
    .sort((a, b) => a - b);
  return hours[Math.floor((hours.length - 1) / 2)] ?? 0;
}
