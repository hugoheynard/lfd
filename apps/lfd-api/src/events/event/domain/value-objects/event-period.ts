import { EventPeriodReversedError } from "../errors/event-errors.js";
import type { EventDate } from "./event-date.js";

/** **Les jours d'un événement**, bornes comprises : un seul, ou plusieurs à la suite. */
export class EventPeriod {
  private constructor(
    readonly start: EventDate,
    readonly end: EventDate,
  ) {}

  /** @throws {EventPeriodReversedError} le dernier jour est avant le premier. */
  static of(start: EventDate, end: EventDate = start): EventPeriod {
    if (end.isBefore(start)) {
      throw new EventPeriodReversedError(start.value, end.value);
    }
    return new EventPeriod(start, end);
  }

  get isSingleDay(): boolean {
    return this.start.equals(this.end);
  }

  includes(day: EventDate): boolean {
    return !day.isBefore(this.start) && !this.end.isBefore(day);
  }

  equals(other: EventPeriod): boolean {
    return this.start.equals(other.start) && this.end.equals(other.end);
  }

  /** La même durée, à partir d'un autre premier jour. */
  startingOn(start: EventDate): EventPeriod {
    return new EventPeriod(start, start.plusDays(this.lastOffset));
  }

  hasSameLengthAs(other: EventPeriod): boolean {
    return this.lastOffset === other.lastOffset;
  }

  private get lastOffset(): number {
    return this.end.daysSince(this.start);
  }
}
