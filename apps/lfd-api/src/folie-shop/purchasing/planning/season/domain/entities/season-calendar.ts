import { addDays } from "@lfd/contracts";

import { InvalidSeasonDayError, SeasonDaysOutOfOrderError } from "../errors/season-errors.js";

const DAY_SHAPE = /^\d{4}-\d{2}-\d{2}$/u;

/** Les quatre jours d'une saison, de Paris, bornes comprises. */
export interface SeasonDays {
  readonly buyingFrom: string;
  readonly buyingTo: string;
  readonly salesFrom: string;
  readonly salesTo: string;
}

/**
 * Des dates dans l'ordre : on achète avant de vendre. Les deux périodes
 * peuvent se chevaucher — on réassort en cours de saison.
 *
 * @throws {InvalidSeasonDayError | SeasonDaysOutOfOrderError}
 */
export function seasonDays(input: SeasonDays): SeasonDays {
  const days = {
    buyingFrom: calendarDay(input.buyingFrom),
    buyingTo: calendarDay(input.buyingTo),
    salesFrom: calendarDay(input.salesFrom),
    salesTo: calendarDay(input.salesTo),
  };
  const { buyingFrom, buyingTo, salesFrom, salesTo } = days;
  const ordered =
    buyingFrom <= buyingTo &&
    salesFrom <= salesTo &&
    buyingFrom <= salesFrom &&
    buyingTo <= salesTo;
  if (!ordered) {
    throw new SeasonDaysOutOfOrderError();
  }
  return days;
}

function calendarDay(value: string): string {
  const day = value.trim();
  // Un jour du calendrier se relit à l'identique ; un 31 février glisserait en mars.
  if (!DAY_SHAPE.test(day) || addDays(day, 0) !== day) {
    throw new InvalidSeasonDayError(value);
  }
  return day;
}
