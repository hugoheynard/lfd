import { addDays, addMinutes, instantToLocal, localToInstant, weekdayOf } from "@lfd/contracts";

const WEEK_DAYS = 7;
const WEEK_MINUTES = WEEK_DAYS * 24 * 60;

export interface Period {
  readonly from: Date;
  /** Exclu. */
  readonly to: Date;
}

/** Une semaine, du lundi 0 h au lundi suivant 0 h, à l'heure de Paris. */
export interface Week extends Period {
  /** Le lundi, `AAAA-MM-JJ`. */
  readonly startsOn: string;
}

export function weekOf(day: string): Week {
  const startsOn = addDays(day, -((weekdayOf(day) + 6) % WEEK_DAYS));
  return { startsOn, from: midnight(startsOn), to: midnight(addDays(startsOn, WEEK_DAYS)) };
}

/** Deux périodes qui se comparent, celle d'une semaine et celle d'avant. */
export interface ComparedPeriods {
  readonly current: Period;
  readonly previous: Period;
  /** La semaine court encore : les deux s'arrêtent à la même heure du même jour. */
  readonly sameHour: boolean;
}

/**
 * Comparer trois jours à sept ferait croire à une chute : une semaine en cours se
 * compare à celle d'avant, arrêtée à la même heure. `null` : elle n'a pas commencé.
 */
export function comparedPeriods({ startsOn, from, to }: Week, now: Date): ComparedPeriods | null {
  if (now < from) {
    return null;
  }
  const previousFrom = midnight(addDays(startsOn, -WEEK_DAYS));
  if (now >= to) {
    return {
      current: { from, to },
      previous: { from: previousFrom, to: from },
      sameHour: false,
    };
  }
  return {
    current: { from, to: now },
    previous: { from: previousFrom, to: aWeekBefore(now) },
    sameHour: true,
  };
}

/** La même heure à Paris ; celle qu'un passage à l'heure d'été a sautée, à 168 heures près. */
function aWeekBefore(now: Date): Date {
  const { day, time } = instantToLocal(now);
  return localToInstant(addDays(day, -WEEK_DAYS), time) ?? addMinutes(now, -WEEK_MINUTES);
}

/** Minuit existe toujours à Paris : l'heure change à 2 h ou à 3 h. */
function midnight(day: string): Date {
  const instant = localToInstant(day, "00:00");
  if (instant === null) {
    throw new RangeError(`minuit introuvable à Paris le ${day}`);
  }
  return instant;
}
