import type {
  InHouseOrderView,
  InHousePointageView,
  InHouseRestaurantView,
  InHouseVatByRateView,
} from '@lfd/backoffice-contracts';

/**
 * **Le relevé valorisé d'un mois de commandes internes, en CSV** — ce que nos
 * restaurants ont reçu, à leur valeur gardée (voir
 * `plan-restaurants-maison-une-seule-regle.md`, § 2).
 *
 * Fait côté navigateur depuis la vue déjà chargée : aucun calcul d'argent
 * nouveau, sinon `HT = TTC − TVA` sur une commande, en centimes entiers. Le
 * total d'un restaurant est celui que le serveur rend (`monthValue`).
 *
 * Mêmes choix que le relevé d'une période (`billing-csv.ts`) parce que le
 * fichier s'ouvre dans un tableur français : séparateur `;`, virgule
 * décimale, BOM UTF-8.
 */

const BOM = '﻿';
const SEPARATOR = ';';

/** `1250` → `12,50`. Deux décimales toujours : une colonne d'argent s'aligne. */
function euros(cents: number): string {
  return (cents / 100).toFixed(2).replace('.', ',');
}

/** `2026-11-12` → `12/11/2026`. */
function frenchDay(isoDay: string): string {
  const [year, month, day] = isoDay.split('-');
  return `${day}/${month}/${year}`;
}

/** `5.5` → `TVA 5,5 %`. */
function rateHeader(rate: number): string {
  return `TVA ${String(rate).replace('.', ',')} %`;
}

/** Échappe une valeur ; une formule de tableur (`=`, `+`, `-`, `@`) est neutralisée. */
function cell(value: string): string {
  const guarded = /^[=+\-@]/u.test(value) ? `'${value}` : value;
  return /[";\n]/u.test(guarded) ? `"${guarded.replace(/"/gu, '""')}"` : guarded;
}

function restaurantName(restaurant: InHouseRestaurantView): string {
  return restaurant.tradeName ?? restaurant.legalName;
}

/** Tous les taux du mois, triés : une colonne par taux, la même pour chaque ligne. */
function ratesOf(view: InHousePointageView): readonly number[] {
  const rates = new Set<number>();
  for (const restaurant of view.restaurants) {
    restaurant.monthValue.vatByRate.forEach((share) => rates.add(share.rate));
    restaurant.orders.forEach((order) =>
      order.offeredVatByRate.forEach((share) => rates.add(share.rate)),
    );
  }
  return [...rates].sort((a, b) => a - b);
}

function vatCells(shares: readonly InHouseVatByRateView[], rates: readonly number[]): string[] {
  return rates.map((rate) => euros(shares.find((share) => share.rate === rate)?.vatCents ?? 0));
}

/** Une commande dont la valeur n'est pas gardée laisse ses montants vides. */
function orderRow(
  restaurant: InHouseRestaurantView,
  order: InHouseOrderView,
  rates: readonly number[],
): string[] {
  const site = order.site ?? null;
  const ttc = order.offeredValueCents;
  const vat = order.offeredVatCents;
  const valued = ttc !== null && vat !== null;
  return [
    restaurantName(restaurant),
    order.orderNumber,
    frenchDay(order.servedOn),
    order.receivedOn === null ? '' : frenchDay(order.receivedOn),
    site === null ? '' : (site.tradeName ?? site.legalName),
    valued ? euros(ttc - vat) : '',
    ...(valued ? vatCells(order.offeredVatByRate, rates) : rates.map(() => '')),
    valued ? euros(ttc) : '',
  ];
}

function totalRow(restaurant: InHouseRestaurantView, rates: readonly number[]): string[] {
  const value = restaurant.monthValue;
  return [
    restaurantName(restaurant),
    'Total du mois',
    '',
    '',
    '',
    euros(value.htCents),
    ...vatCells(value.vatByRate, rates),
    euros(value.ttcCents),
  ];
}

/** Le CSV du mois : par restaurant, ses commandes puis sa ligne de total. */
export function inHouseMonthCsv(view: InHousePointageView): string {
  const rates = ratesOf(view);
  const header = [
    'Restaurant',
    'Commande',
    'Servie le',
    'Remise le',
    'Site',
    'HT',
    ...rates.map(rateHeader),
    'TTC',
  ];
  const rows = view.restaurants.flatMap((restaurant) => [
    ...restaurant.orders.map((order) => orderRow(restaurant, order, rates)),
    totalRow(restaurant, rates),
  ]);
  const lines = [header, ...rows].map((row) => row.map(cell).join(SEPARATOR));
  return `${BOM}${lines.join('\r\n')}\r\n`;
}

/** `restaurants-2026-11.csv`. */
export function inHouseMonthFileName(month: string): string {
  return `restaurants-${month}.csv`;
}
