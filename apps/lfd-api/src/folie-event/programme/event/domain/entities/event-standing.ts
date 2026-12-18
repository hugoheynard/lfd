import { assertSeenVersion } from "../../../shared/domain/seen-version.js";
import { DateOfRecurringEventError, EventNotPublishableError } from "../errors/event-errors.js";
import { advanced } from "./event-editing.js";
import {
  alreadyDone,
  standingAfter,
  type EventTransition,
  type Standing,
} from "./event-lifecycle.js";
import type { EventState } from "./event-state.js";
import { missingToPublish, type PublicationConditions } from "./publishability.js";

/** Comment l'événement se nomme dans un refus : son titre, ou son numéro et son jour. */
export interface EventNames {
  readonly title: string;
  readonly label: string;
}

/**
 * L'état après une transition de cycle de vie ; `null` : c'était déjà fait.
 * Une date de rendez-vous ne s'archive ni ne se restaure à la main : c'est son
 * calendrier qui l'écarte.
 *
 * @throws {DateOfRecurringEventError} archiver ou restaurer une date de rendez-vous.
 */
export function moved(
  state: EventState,
  transition: EventTransition,
  seenVersion: number,
  names: EventNames,
  check?: () => void,
): EventState | null {
  if (alreadyDone(state.standing.status, transition)) {
    return null;
  }
  assertSeenVersion(state.version, seenVersion, names.title);
  if (state.origin !== null && (transition === "archive" || transition === "restore")) {
    throw new DateOfRecurringEventError(names.label);
  }
  return stood(state, transition, names.title, {}, check);
}

/** L'état après une transition admise ; `check` refuse après la règle de cycle de vie. */
export function stood(
  state: EventState,
  transition: EventTransition,
  title: string,
  why: Partial<Omit<Standing, "status">> = {},
  check?: () => void,
): EventState {
  const next = standingAfter(state.standing, transition, title, why);
  check?.();
  return advanced(state, { standing: next });
}

/** @throws {EventNotPublishableError} il manque de quoi mettre en ligne. */
export function assertPublishable(
  state: EventState,
  conditions: PublicationConditions,
  title: string,
): void {
  const missing = missingToPublish(state.content, conditions);
  if (missing.length > 0) {
    throw new EventNotPublishableError(title, missing);
  }
}

/** L'état après une annulation ; `null` : déjà annulé pour ce même motif. */
export function cancelled(
  state: EventState,
  reason: string,
  seenVersion: number,
  title: string,
): EventState | null {
  if (state.standing.cancellationReason === reason) {
    return null;
  }
  assertSeenVersion(state.version, seenVersion, title);
  return stood(state, "cancel", title, { cancellationReason: reason });
}
