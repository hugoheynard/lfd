import { addMinutes } from "@lfd/contracts";

import { InvalidSessionError, UnknownEventLineError } from "../errors/event-errors.js";
import { instantOf, readable } from "../value-objects/paris-moment.js";

/** Une séance telle que l'équipe la saisit, à l'heure de Paris. */
export interface SessionInput {
  /** Absent : une séance neuve. */
  readonly id?: string | undefined;
  readonly day: string;
  readonly startTime: string;
  readonly durationMinutes: number;
  /** L'ouverture des portes, en minutes avant le début. */
  readonly doorsMinutesBefore: number;
  readonly capacity: number;
}

export interface Session {
  readonly id: string;
  readonly doorsAt: Date;
  readonly startsAt: Date;
  readonly endsAt: Date;
  readonly capacity: number;
  /**
   * La séance qu'elle remplace, à la nouvelle date d'un report (`plan-e5.md`,
   * § 6.3) ; absent ou `null` : une séance d'origine.
   */
  readonly rescheduledFrom?: string | null;
}

const MAX_SESSIONS = 30;
const MAX_DURATION_MINUTES = 3 * 24 * 60;
const MAX_DOORS_MINUTES = 24 * 60;
const MAX_CAPACITY = 1_000_000;

/**
 * La liste que l'écran renvoie, confrontée à celle de l'événement. Une séance
 * garde son identifiant : les billets pointeront dessus.
 *
 * @throws {UnknownEventLineError} un identifiant que l'événement n'a pas.
 */
export function sessionsFrom(
  current: readonly Session[],
  inputs: readonly SessionInput[],
  nextId: () => string,
): readonly Session[] {
  if (inputs.length > MAX_SESSIONS) {
    throw new InvalidSessionError(`Un événement compte ${String(MAX_SESSIONS)} séances au plus.`);
  }
  const left = new Map(current.map((session) => [session.id, session]));
  return inputs
    .map((input) => {
      const known = input.id === undefined ? undefined : left.get(input.id);
      if (input.id !== undefined && known === undefined) {
        throw new UnknownEventLineError("séance");
      }
      left.delete(input.id ?? "");
      const session = sessionOf(input.id ?? nextId(), input);
      // Une séance reportée garde ce qu'elle remplace, quoi qu'on y corrige ensuite.
      const from = known?.rescheduledFrom;
      return from === undefined || from === null ? session : { ...session, rescheduledFrom: from };
    })
    .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime() || a.id.localeCompare(b.id));
}

export function totalCapacity(sessions: readonly Session[]): number {
  return sessions.reduce((total, session) => total + session.capacity, 0);
}

/** « 2026-12-18 22:00, 240 min, portes 30 min avant, 800 places ». */
export function saySession({ doorsAt, startsAt, endsAt, capacity }: Session): string {
  const doors = minutesBetween(doorsAt, startsAt);
  return `${readable(startsAt)}, ${String(minutesBetween(startsAt, endsAt))} min, portes ${String(doors)} min avant, ${String(capacity)} places`;
}

export function minutesBetween(from: Date, to: Date): number {
  return Math.round((to.getTime() - from.getTime()) / 60_000);
}

/** Les nombres d'une séance, sans regarder son jour. `on` ouvre le refus. */
export function assertSessionNumbers(
  {
    durationMinutes,
    doorsMinutesBefore,
    capacity,
  }: Pick<SessionInput, "durationMinutes" | "doorsMinutesBefore" | "capacity">,
  on: string,
): void {
  if (!isWhole(durationMinutes, 1, MAX_DURATION_MINUTES)) {
    throw new InvalidSessionError(`${on} : la durée va d'une minute à trois jours.`);
  }
  if (!isWhole(doorsMinutesBefore, 0, MAX_DOORS_MINUTES)) {
    throw new InvalidSessionError(
      `${on} : les portes ouvrent au plus tôt 24 heures avant, et au plus tard au début.`,
    );
  }
  if (!isWhole(capacity, 1, MAX_CAPACITY)) {
    throw new InvalidSessionError(`${on} : donnez un nombre de places entier, d'au moins 1.`);
  }
}

/** @throws {InvalidSessionError} un nombre hors des bornes. */
export function sessionOf(id: string, input: SessionInput): Session {
  const { durationMinutes, doorsMinutesBefore, capacity } = input;
  assertSessionNumbers(input, `Séance du ${input.day}`);
  const startsAt = instantOf({ day: input.day, time: input.startTime });
  return {
    id,
    doorsAt: addMinutes(startsAt, -doorsMinutesBefore),
    startsAt,
    endsAt: addMinutes(startsAt, durationMinutes),
    capacity,
  };
}

function isWhole(value: number, min: number, max: number): boolean {
  return Number.isSafeInteger(value) && value >= min && value <= max;
}
