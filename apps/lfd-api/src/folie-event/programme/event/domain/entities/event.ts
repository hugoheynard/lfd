import { instantToLocal } from "@lfd/contracts";

import { assertSeenVersion } from "../../../shared/domain/seen-version.js";
import {
  CopyDayRequiredError,
  EventNotEditableError,
  QuotaAboveCapacityError,
  ThemeNotSelectableError,
  VenueNotSelectableError,
} from "../errors/event-errors.js";
import { daysBetween, instantOf, shifted } from "../value-objects/paris-moment.js";
import {
  checkedDetails,
  detailsChanges,
  type EventDetails,
  type EventDetailsChanges,
  type EventDetailsInput,
} from "./event-details.js";
import { lineChanges, sayTheSame, type LineChanges } from "./line-changes.js";
import {
  minutesBetween,
  saySession,
  sessionsFrom,
  totalCapacity,
  type Session,
  type SessionInput,
} from "./session-list.js";
import {
  sayTicketType,
  ticketTypesFrom,
  type TicketType,
  type TicketTypeInput,
} from "./ticket-type-list.js";

export type EventStatus = "draft" | "published" | "paused" | "cancelled" | "archived";

export interface EventIdentity {
  readonly id: string;
  /** `EV-2026-0042`, donné à la création et jamais changé. */
  readonly number: string;
  readonly legalEntityId: string;
}

export interface EventSnapshot extends EventIdentity, EventDetails {
  readonly sessions: readonly Session[];
  readonly ticketTypes: readonly TicketType[];
  readonly status: EventStatus;
  readonly version: number;
}

/** Un lieu ou un thème proposé à l'événement. */
export interface Choice {
  readonly id: string;
  readonly legalEntityId: string;
  readonly inService: boolean;
}

export interface EventChoices {
  readonly venue: Choice | null;
  readonly theme: Choice | null;
}

interface Content {
  readonly details: EventDetails;
  readonly sessions: readonly Session[];
  readonly ticketTypes: readonly TicketType[];
}

/**
 * **Un événement** : ses textes, son lieu, ses séances et ses tarifs. D'une
 * seule société et pour toujours ; pour l'emmener ailleurs, on le copie.
 *
 * Les places prises n'y entrent jamais : chaque vente attendrait alors la
 * personne qui corrige la fiche.
 */
export class Event {
  private constructor(
    private readonly identity: EventIdentity,
    private content: Content,
    private readonly status: EventStatus,
    private currentVersion: number,
  ) {}

  static draft(identity: EventIdentity, input: EventDetailsInput, choices: EventChoices): Event {
    assertSelectable(identity.legalEntityId, choices, null);
    const details = checkedDetails(input, idsOf(choices));
    return new Event(identity, { details, sessions: [], ticketTypes: [] }, "draft", 1);
  }

  static rehydrate(row: EventSnapshot): Event {
    const { id, number, legalEntityId, sessions, ticketTypes, status, version, ...details } = row;
    return new Event(
      { id, number, legalEntityId },
      { details, sessions, ticketTypes },
      status,
      version,
    );
  }

  get id(): string {
    return this.identity.id;
  }

  get number(): string {
    return this.identity.number;
  }

  get legalEntityId(): string {
    return this.identity.legalEntityId;
  }

  get title(): string {
    return this.content.details.title.fr;
  }

  get slug(): string {
    return this.content.details.slug;
  }

  /** Corrige textes, affiche, adresse, ouverture, lieu et thème. `null` : rien ne change. */
  correct(
    input: EventDetailsInput,
    choices: EventChoices,
    seenVersion: number,
  ): EventDetailsChanges | null {
    const before = this.content.details;
    const details = checkedDetails(input, idsOf(choices));
    const changes = detailsChanges(before, details);
    if (changes === null) {
      return null;
    }
    this.assertEditable(seenVersion);
    assertSelectable(this.legalEntityId, choices, before);
    this.write({ ...this.content, details });
    return changes;
  }

  /** Remplace la liste des séances ; celle qui manque est archivée. `null` : rien ne change. */
  setSessions(
    inputs: readonly SessionInput[],
    nextId: () => string,
    seenVersion: number,
  ): LineChanges | null {
    return this.replaceLines(seenVersion, () => {
      const before = this.content.sessions;
      const sessions = sessionsFrom(before, inputs, nextId);
      return {
        next: { ...this.content, sessions },
        changes: lineChanges(before, sessions, saySession),
        replayed: sayTheSame(before, sessions, saySession),
      };
    });
  }

  /** Remplace la liste des tarifs, dans l'ordre donné. `null` : rien ne change. */
  setTicketTypes(
    inputs: readonly TicketTypeInput[],
    nextId: () => string,
    seenVersion: number,
  ): LineChanges | null {
    return this.replaceLines(seenVersion, () => {
      const before = this.content.ticketTypes;
      const ticketTypes = ticketTypesFrom(before, inputs, nextId);
      return {
        next: { ...this.content, ticketTypes },
        changes: lineChanges(before, ticketTypes, sayTicketType),
        replayed: sayTheSame(before, ticketTypes, sayTicketType),
      };
    });
  }

  /** Suit une image remplacée à la médiathèque, quel que soit l'état. */
  repointPoster(from: string, to: string): boolean {
    if (this.content.details.posterUrl !== from) {
      return false;
    }
    this.write({ ...this.content, details: { ...this.content.details, posterUrl: to } });
    return true;
  }

  /**
   * Un brouillon neuf au même contenu, ses séances et ses dates de vente
   * décalées pour que la première séance tombe `day`. Les horaires restent :
   * 22 h reste 22 h. La date d'ouverture de la page ne suit pas.
   *
   * @throws {CopyDayRequiredError} l'événement a des séances, et aucun jour n'est donné.
   */
  copyFor(
    identity: EventIdentity,
    to: { readonly day: string | null; readonly slug: string; readonly nextId: () => string },
    choices: EventChoices,
  ): Event {
    assertSelectable(identity.legalEntityId, choices, null);
    const days = this.daysUntil(to.day);
    const moved = (instant: Date | null) =>
      instant === null ? null : instantOf(shifted(instant, days));
    const { details, sessions, ticketTypes } = this.content;
    return new Event(
      identity,
      {
        details: { ...details, ...idsOf(choices), slug: to.slug, opensAt: null },
        sessions: sessionsFrom(
          [],
          sessions.map((session) => shiftedInput(session, days)),
          to.nextId,
        ),
        ticketTypes: ticketTypes.map((type) => ({
          ...type,
          id: to.nextId(),
          salesOpenAt: moved(type.salesOpenAt),
          salesCloseAt: moved(type.salesCloseAt),
        })),
      },
      "draft",
      1,
    );
  }

  toPersistence(): EventSnapshot {
    const { details, sessions, ticketTypes } = this.content;
    return {
      ...this.identity,
      ...details,
      sessions,
      ticketTypes,
      status: this.status,
      version: this.currentVersion,
    };
  }

  private replaceLines(
    seenVersion: number,
    work: () => {
      readonly next: Content;
      readonly changes: LineChanges | null;
      readonly replayed: boolean;
    },
  ): LineChanges | null {
    const { next, changes, replayed } = work();
    if (changes === null || (replayed && seenVersion < this.currentVersion)) {
      return null;
    }
    this.assertEditable(seenVersion);
    assertQuotasHold(next);
    this.write(next);
    return changes;
  }

  private daysUntil(day: string | null): number {
    const [first] = this.content.sessions;
    if (first === undefined) {
      return 0;
    }
    if (day === null) {
      throw new CopyDayRequiredError();
    }
    return daysBetween(instantToLocal(first.startsAt).day, day);
  }

  private assertEditable(seenVersion: number): void {
    assertSeenVersion(this.currentVersion, seenVersion, this.title);
    if (this.status !== "draft") {
      throw new EventNotEditableError(this.title);
    }
  }

  private write(content: Content): void {
    this.content = content;
    this.currentVersion += 1;
  }
}

function shiftedInput(session: Session, days: number): SessionInput {
  const { day, time } = shifted(session.startsAt, days);
  return {
    day,
    startTime: time,
    durationMinutes: minutesBetween(session.startsAt, session.endsAt),
    doorsMinutesBefore: minutesBetween(session.doorsAt, session.startsAt),
    capacity: session.capacity,
  };
}

function idsOf({ venue, theme }: EventChoices) {
  return { venueId: venue?.id ?? null, themeId: theme?.id ?? null };
}

/** Un choix archivé reste permis à qui l'avait déjà ; une autre société, jamais. */
function assertSelectable(
  legalEntityId: string,
  { venue, theme }: EventChoices,
  before: EventDetails | null,
): void {
  const refused = (choice: Choice | null, held: string | null | undefined) =>
    choice !== null &&
    (choice.legalEntityId !== legalEntityId || (!choice.inService && choice.id !== held));
  if (refused(venue, before?.venueId)) {
    throw new VenueNotSelectableError();
  }
  if (refused(theme, before?.themeId)) {
    throw new ThemeNotSelectableError();
  }
}

/** Sans séance, rien à comparer : les tarifs peuvent se saisir d'abord. */
function assertQuotasHold({ sessions, ticketTypes }: Content): void {
  if (sessions.length === 0) {
    return;
  }
  const capacity = totalCapacity(sessions);
  for (const { name, quota } of ticketTypes) {
    if (quota !== null && quota > capacity) {
      throw new QuotaAboveCapacityError(name.fr, quota, capacity);
    }
  }
}
