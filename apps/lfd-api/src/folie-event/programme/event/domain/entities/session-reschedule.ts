import { assertSeenVersion } from "../../../shared/domain/seen-version.js";
import { UnknownEventLineError } from "../errors/event-errors.js";
import {
  RescheduleInThePastError,
  RescheduleNeedsClosedSaleError,
  SessionAlreadyStartedError,
  VenueSharedBySessionsError,
} from "../errors/reschedule-errors.js";
import { readable } from "../value-objects/paris-moment.js";
import { assertSelectable, type Choice } from "./event-choices.js";
import { written } from "./event-editing.js";
import type { EventState } from "./event-state.js";
import { sessionOf, type Session, type SessionInput } from "./session-list.js";

/** Le report tel que l'équipe le saisit : la séance, sa nouvelle date, sa jauge et son lieu. */
export interface RescheduleInput {
  readonly sessionId: string;
  readonly to: Omit<SessionInput, "id">;
  /** Le lieu de la nouvelle séance, lu dans le périmètre de la personne ; `null` : aucun. */
  readonly venue: Choice | null;
}

/** Ce que le report a fait : l'ancienne séance, archivée, et celle qui la remplace. */
export interface SessionMove {
  readonly from: Session;
  readonly to: Session;
  readonly venueChanged: boolean;
}

interface Who {
  readonly title: string;
  readonly legalEntityId: string;
}

/**
 * **Reporter une séance** (`plan-e5.md`, § 6.3 et § 12.2 q7) : l'ancienne est
 * archivée, une nouvelle naît avec sa date, sa jauge et son lieu, et désigne
 * l'ancienne. Seulement vente fermée (l'événement suspendu), la séance pas
 * commencée, la nouvelle date à venir. Le lieu est celui de l'événement : il
 * ne change que si la séance reportée est la seule.
 *
 * Que la nouvelle jauge tienne les billets, qu'aucun paiement ne soit en cours
 * et qu'aucun billet ne soit entré, la billetterie le juge : elle seule voit
 * les billets.
 *
 * @returns `null` : la séance est déjà reportée (un envoi rejoué), rien ne change.
 * @throws {UnknownEventLineError} la séance n'est pas dans l'événement.
 * @throws {RescheduleNeedsClosedSaleError} l'événement n'est pas suspendu.
 * @throws {SessionAlreadyStartedError} la séance a commencé.
 * @throws {RescheduleInThePastError} la nouvelle date est passée.
 * @throws {VenueSharedBySessionsError} le lieu changerait pour d'autres séances.
 */
export function sessionRescheduled(
  state: EventState,
  who: Who,
  input: RescheduleInput,
  newId: () => string,
  seenVersion: number,
  at: Date,
): { readonly state: EventState; readonly move: SessionMove } | null {
  const { sessions, details } = state.content;
  const from = sessions.find(({ id }) => id === input.sessionId);
  if (from === undefined) {
    if (sessions.some(({ rescheduledFrom }) => rescheduledFrom === input.sessionId)) {
      return null;
    }
    throw new UnknownEventLineError("séance");
  }
  assertSeenVersion(state.version, seenVersion, who.title);
  if (state.standing.status !== "paused") {
    throw new RescheduleNeedsClosedSaleError(who.title);
  }
  if (at.getTime() >= from.startsAt.getTime()) {
    throw new SessionAlreadyStartedError(readable(from.startsAt));
  }
  const to: Session = { ...sessionOf(newId(), input.to), rescheduledFrom: from.id };
  if (to.startsAt.getTime() <= at.getTime()) {
    throw new RescheduleInThePastError(readable(to.startsAt));
  }
  const venueId = input.venue?.id ?? null;
  const venueChanged = venueId !== details.venueId;
  if (venueChanged) {
    const others = sessions.length - 1;
    if (others > 0) {
      throw new VenueSharedBySessionsError(who.title, others);
    }
    assertSelectable(who.legalEntityId, { venue: input.venue, theme: null }, details);
  }
  const next = [...sessions.filter(({ id }) => id !== from.id), to].sort(
    (a, b) => a.startsAt.getTime() - b.startsAt.getTime() || a.id.localeCompare(b.id),
  );
  const content = { ...state.content, details: { ...details, venueId }, sessions: next };
  return {
    state: written(state, content, who.title, { byHand: true, cardAccountsReady: null }),
    move: { from, to, venueChanged },
  };
}
