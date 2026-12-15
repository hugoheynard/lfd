import { addDays, localToInstant } from "@lfd/contracts";

import {
  FutureValuationPeriodError,
  InvalidValuationDayError,
  InvalidValuationMonthError,
  ReversedValuationPeriodError,
  UnfinishedValuationDayError,
  UnfinishedValuationMonthError,
} from "./valuation-errors.js";

const DAY_SHAPE = /^\d{4}-\d{2}-\d{2}$/u;
const MONTH_SHAPE = /^\d{4}-(?:0[1-9]|1[0-2])$/u;
/** Assez pour sortir de n'importe quel mois depuis son premier jour. */
const DAYS_PAST_ANY_MONTH = 31;

/**
 * **Une période de jours de Paris**, bornes comprises, et ses instants : du
 * premier minuit inclus au minuit qui suit le dernier jour, exclu. Un jour de
 * changement d'heure dure 23 ou 25 heures, et y entre entier.
 */
export class ValuationPeriod {
  private constructor(
    readonly from: string,
    readonly to: string,
    readonly start: Date,
    /** Exclu. */
    readonly end: Date,
  ) {}

  /**
   * @param today le jour de Paris : la période peut le comprendre, pas le dépasser.
   * @throws {InvalidValuationDayError | ReversedValuationPeriodError | FutureValuationPeriodError}
   */
  static of(days: { readonly from: string; readonly to: string }, today: string): ValuationPeriod {
    const from = day(days.from);
    const to = day(days.to);
    if (from > to) {
      throw new ReversedValuationPeriodError(from, to);
    }
    if (to > today) {
      throw new FutureValuationPeriodError(to);
    }
    return new ValuationPeriod(from, to, startOf(from), startOf(addDays(to, 1)));
  }

  /**
   * Un mois entier et fini (`AAAA-MM`) : le registre ne s'écrit qu'au présent,
   * son export ne changera donc plus.
   *
   * @throws {InvalidValuationMonthError | UnfinishedValuationMonthError}
   */
  static ofMonth(month: string, today: string): ValuationPeriod {
    if (!MONTH_SHAPE.test(month)) {
      throw new InvalidValuationMonthError(month);
    }
    const first = `${month}-01`;
    const next = `${addDays(first, DAYS_PAST_ANY_MONTH).slice(0, month.length)}-01`;
    if (next > today) {
      throw new UnfinishedValuationMonthError(month);
    }
    return ValuationPeriod.of({ from: first, to: addDays(next, -1) }, today);
  }
}

/**
 * L'instant où un jour passé s'est fini.
 *
 * @throws {InvalidValuationDayError | UnfinishedValuationDayError}
 */
export function endOfPastDay(value: string, today: string): Date {
  const past = day(value);
  if (past >= today) {
    throw new UnfinishedValuationDayError(past);
  }
  return startOf(addDays(past, 1));
}

function day(value: string): string {
  if (!DAY_SHAPE.test(value) || addDays(value, 0) !== value) {
    throw new InvalidValuationDayError(value);
  }
  return value;
}

function startOf(value: string): Date {
  const instant = localToInstant(value, "00:00");
  if (instant === null) {
    throw new InvalidValuationDayError(value);
  }
  return instant;
}
