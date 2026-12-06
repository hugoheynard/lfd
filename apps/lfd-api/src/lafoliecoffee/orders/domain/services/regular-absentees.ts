import type { RegularAbsenteeView } from "@lfd/backoffice-contracts";

import type { OrderedDay } from "../ports/order-rhythm.reader.js";

const DAYS_IN_WEEK = 7;
const ROUNDING = 10;

/** Le seuil de régularité : au moins `minDaysPerWeek` jours par semaine sur `weeks` semaines. */
export interface RegularityRule {
  readonly minDaysPerWeek: number;
  readonly weeks: number;
}

export interface RegularAbsentees {
  readonly regularCount: number;
  readonly absentees: readonly RegularAbsenteeView[];
}

/** La fenêtre observée : les `weeks` semaines qui finissent la VEILLE du jour visé. */
export function rhythmWindow(day: string, weeks: number): { from: string; to: string } {
  const target = new Date(`${day}T00:00:00.000Z`);
  const shift = (days: number): string =>
    new Date(target.getTime() + days * 86_400_000).toISOString().slice(0, 10);
  return { from: shift(-weeks * DAYS_IN_WEEK), to: shift(-1) };
}

/**
 * **Les réguliers absents** : un compte est régulier quand il a commandé, en
 * moyenne, au moins `minDaysPerWeek` jours de service par semaine sur la
 * fenêtre ; absent quand il n'a rien pour le jour visé. Les plus réguliers
 * d'abord — c'est l'ordre dans lequel on décroche le téléphone.
 */
export function regularAbsenteesOf(
  history: readonly OrderedDay[],
  orderedFor: ReadonlySet<string>,
  rule: RegularityRule,
): RegularAbsentees {
  const byCompany = new Map<string, { first: OrderedDay; days: Set<string>; last: string }>();
  for (const entry of history) {
    const current = byCompany.get(entry.companyId) ?? {
      first: entry,
      days: new Set(),
      last: entry.day,
    };
    current.days.add(entry.day);
    byCompany.set(entry.companyId, {
      ...current,
      last: entry.day > current.last ? entry.day : current.last,
    });
  }
  const regulars = [...byCompany.values()]
    .map((company) => ({ ...company, perWeek: company.days.size / rule.weeks }))
    .filter((company) => company.perWeek >= rule.minDaysPerWeek);
  const absentees = regulars
    .filter((company) => !orderedFor.has(company.first.companyId))
    .sort((a, b) => b.perWeek - a.perWeek || a.first.name.localeCompare(b.first.name, "fr"))
    .map((company) => ({
      companyId: company.first.companyId,
      reference: company.first.reference,
      name: company.first.name,
      orderedDays: company.days.size,
      daysPerWeek: Math.round(company.perWeek * ROUNDING) / ROUNDING,
      lastServiceDay: company.last,
    }));
  return { regularCount: regulars.length, absentees };
}
