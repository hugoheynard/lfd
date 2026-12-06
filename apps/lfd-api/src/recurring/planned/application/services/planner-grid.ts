import type { PlannedColumnView, PlannedDayView, PlannedLineCheckView } from "@lfd/shop-contracts";

import type {
  PlannedBasketCheckItem,
  PlannedLineCheck,
} from "../../../channels/commerce/planned-basket-check.js";
import type { IsoDate } from "../../../basket/domain/value-objects/iso-date.js";

/** Ce qui décide des jours affichés. */
export interface PlannerGridInput {
  readonly from: IsoDate;
  readonly today: IsoDate;
  readonly last: IsoDate;
  /** Le dernier jour de la période servie. */
  readonly to: IsoDate;
  readonly columns: readonly PlannedColumnView[];
  /** Les jours qui ont une commande directe dans la période. */
  readonly directDays: readonly string[];
}

/**
 * Les colonnes que l'écran montre : un brouillon d'un jour passé disparaît
 * (il n'a pas été converti, et ce n'est pas un refus, § 3.3) ; une issue
 * reste lisible.
 */
export function visibleColumns(
  columns: readonly PlannedColumnView[],
  today: IsoDate,
): PlannedColumnView[] {
  return columns.filter((column) => column.status !== "draft" || column.day >= today.value);
}

/**
 * Les jours affichés de la période : le jour de départ s'il est planifiable
 * (ramené à aujourd'hui s'il est passé, et seulement si aujourd'hui est dans
 * la période : un jour vide passé ne s'affiche pas), chaque jour à venir qui
 * a une colonne en brouillon, chaque jour — passé compris — qui a une colonne
 * passée, refusée ou manquée, et chaque jour qui a une commande directe : une
 * commande reste visible (demandé par Hugo le 2026-12-06). Triés, sans doublon.
 */
export function shownDays(input: PlannerGridInput): string[] {
  const start = input.from.isBefore(input.today) ? input.today : input.from;
  const shown = new Set<string>(input.directDays);
  if (!start.isAfter(input.last) && !start.isAfter(input.to)) {
    shown.add(start.value);
  }
  for (const column of input.columns) {
    if (column.status !== "draft" || column.day >= input.today.value) {
      shown.add(column.day);
    }
  }
  return [...shown].sort();
}

/** Les colonnes groupées par jour, dans l'ordre des jours puis des créneaux lus. */
export function groupByDay(columns: readonly PlannedColumnView[]): PlannedDayView[] {
  const days = new Map<string, PlannedColumnView[]>();
  for (const column of columns) {
    days.set(column.day, [...(days.get(column.day) ?? []), column]);
  }
  return [...days.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([day, dayColumns]) => ({ day, columns: dayColumns }));
}

/**
 * La grille à vérifier (§ 4 bis) : chaque ligne d'une colonne en brouillon
 * d'un jour affiché, par colonne ; et chaque favori de la société, pour
 * chaque jour affiché encore à venir. Un jour passé n'est qu'un historique :
 * rien n'y est vérifié.
 */
export function gridItems(
  shown: readonly string[],
  columns: readonly PlannedColumnView[],
  favorites: readonly string[],
  today: IsoDate,
): PlannedBasketCheckItem[] {
  const items: PlannedBasketCheckItem[] = [];
  for (const day of shown.filter((shownDay) => shownDay >= today.value)) {
    for (const column of columns) {
      if (column.day === day && column.status === "draft") {
        column.lines.forEach((line) =>
          items.push({ sku: line.sku, day, columnId: column.id, quantity: line.quantity }),
        );
      }
    }
    favorites.forEach((sku) => items.push({ sku, day, columnId: null, quantity: null }));
  }
  return items;
}

/** Une réponse du commerce, telle que l'écran la lit. */
export function checkView(check: PlannedLineCheck): PlannedLineCheckView {
  return {
    sku: check.sku,
    day: check.day,
    columnId: check.columnId,
    closesAt: check.closesAt === null ? null : check.closesAt.toISOString(),
    blocking: check.blocking,
    quantityIndependent: check.quantityIndependent,
  };
}
