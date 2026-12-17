import { instantToLocal } from "@lfd/contracts";

import { assertSeenVersion } from "../../../shared/domain/seen-version.js";
import {
  DraftRequiredError,
  EventMustStayPublishableError,
  EventNotEditableError,
  EventNotPublishableError,
} from "../errors/event-errors.js";
import { cancellationReason } from "../value-objects/cancellation-reason.js";
import { assertSelectable, idsOf, type EventChoices } from "./event-choices.js";
import {
  assertQuotasHold,
  copiedContent,
  type CopyTarget,
  type EventContent,
} from "./event-content.js";
import {
  checkedDetails,
  detailsChanges,
  type EventDetails,
  type EventDetailsChanges,
  type EventDetailsInput,
} from "./event-details.js";
import {
  alreadyDone,
  isOnline,
  statusAfter,
  type EventStatus,
  type EventTransition,
} from "./event-lifecycle.js";
import { lineChanges, sayTheSame, type LineChanges } from "./line-changes.js";
import { missingContent, missingToPublish, type PublicationConditions } from "./publishability.js";
import { saySession, sessionsFrom, type Session, type SessionInput } from "./session-list.js";
import {
  sayTicketType,
  ticketTypesFrom,
  type TicketType,
  type TicketTypeInput,
} from "./ticket-type-list.js";

export interface EventIdentity {
  readonly id: string;
  /** `EV-2026-0042`, donné à la création et jamais changé. */
  readonly number: string;
  readonly legalEntityId: string;
}

export interface EventSnapshot extends EventIdentity, EventDetails, Standing {
  readonly sessions: readonly Session[];
  readonly ticketTypes: readonly TicketType[];
  readonly version: number;
}

interface Standing {
  readonly status: EventStatus;
  /** Le motif, si et seulement si l'événement est annulé. */
  readonly cancellationReason: string | null;
}

const DRAFT: Standing = { status: "draft", cancellationReason: null };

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
    private content: EventContent,
    private standing: Standing,
    private currentVersion: number,
  ) {}

  static draft(identity: EventIdentity, input: EventDetailsInput, choices: EventChoices): Event {
    assertSelectable(identity.legalEntityId, choices, null);
    const details = checkedDetails(input, idsOf(choices));
    return new Event(identity, { details, sessions: [], ticketTypes: [] }, DRAFT, 1);
  }

  static rehydrate(row: EventSnapshot): Event {
    const { id, number, legalEntityId, sessions, ticketTypes, version, ...rest } = row;
    const { status, cancellationReason: reason, ...details } = rest;
    return new Event(
      { id, number, legalEntityId },
      { details, sessions, ticketTypes },
      { status, cancellationReason: reason },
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

  /** Le numéro et le premier jour : les dates d'un rendez-vous ont toutes le même titre. */
  get label(): string {
    const [first] = this.content.sessions;
    return first === undefined
      ? this.number
      : `${this.number} (${instantToLocal(first.startsAt).day})`;
  }

  get slug(): string {
    return this.content.details.slug;
  }

  get venueId(): string | null {
    return this.content.details.venueId;
  }

  /** Corrige textes, affiche, adresse, ouverture, lieu et thème ; en ligne, pas le lieu. `null` : rien ne change. */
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
    this.assertEditable(seenVersion, { draftOnly: changes.venueId !== undefined });
    assertSelectable(this.legalEntityId, choices, before);
    this.write({ ...this.content, details });
    return changes;
  }

  /** Remplace la liste des séances, en brouillon seulement ; celle qui manque est archivée. `null` : rien ne change. */
  setSessions(
    inputs: readonly SessionInput[],
    nextId: () => string,
    seenVersion: number,
  ): LineChanges | null {
    return this.replaceLines(seenVersion, { draftOnly: true }, () => {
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
    return this.replaceLines(seenVersion, { draftOnly: false }, () => {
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
    this.content = { ...this.content, details: { ...this.content.details, posterUrl: to } };
    this.currentVersion += 1;
    return true;
  }

  /** Met en ligne. `false` : c'était déjà fait. */
  publish(conditions: PublicationConditions, seenVersion: number): boolean {
    return this.goOnline("publish", conditions, seenVersion);
  }

  /** Remet en ligne un événement suspendu, aux mêmes conditions que publier. */
  resume(conditions: PublicationConditions, seenVersion: number): boolean {
    return this.goOnline("resume", conditions, seenVersion);
  }

  /** Repasse en brouillon, pour tout corriger. */
  withdraw(seenVersion: number): boolean {
    return this.move("withdraw", seenVersion);
  }

  pause(seenVersion: number): boolean {
    return this.move("pause", seenVersion);
  }

  archive(seenVersion: number): boolean {
    return this.move("archive", seenVersion);
  }

  restore(seenVersion: number): boolean {
    return this.move("restore", seenVersion);
  }

  /** Annule pour de bon. `null` : déjà annulé pour ce même motif ; sinon, le motif retenu. */
  cancel(why: string, seenVersion: number): string | null {
    const reason = cancellationReason(why);
    if (this.standing.cancellationReason === reason) {
      return null;
    }
    this.stand("cancel", seenVersion, reason);
    return reason;
  }

  /** Un brouillon neuf au même contenu, décalé au jour donné (`copiedContent`). */
  copyFor(identity: EventIdentity, to: CopyTarget, choices: EventChoices): Event {
    assertSelectable(identity.legalEntityId, choices, null);
    return new Event(identity, copiedContent(this.content, to, idsOf(choices)), DRAFT, 1);
  }

  toPersistence(): EventSnapshot {
    const { details, sessions, ticketTypes } = this.content;
    return {
      ...this.identity,
      ...details,
      sessions,
      ticketTypes,
      ...this.standing,
      version: this.currentVersion,
    };
  }

  private goOnline(
    transition: "publish" | "resume",
    conditions: PublicationConditions,
    seenVersion: number,
  ): boolean {
    return this.move(transition, seenVersion, () => {
      const missing = missingToPublish(this.content, conditions);
      if (missing.length > 0) {
        throw new EventNotPublishableError(this.title, missing);
      }
    });
  }

  private move(transition: EventTransition, seenVersion: number, check?: () => void): boolean {
    if (alreadyDone(this.standing.status, transition)) {
      return false;
    }
    this.stand(transition, seenVersion, null, check);
    return true;
  }

  private stand(
    transition: EventTransition,
    seenVersion: number,
    reason: string | null,
    check?: () => void,
  ): void {
    assertSeenVersion(this.currentVersion, seenVersion, this.title);
    const status = statusAfter(this.standing.status, transition, this.title);
    check?.();
    this.standing = { status, cancellationReason: reason };
    this.currentVersion += 1;
  }

  private replaceLines(
    seenVersion: number,
    scope: { readonly draftOnly: boolean },
    work: () => {
      readonly next: EventContent;
      readonly changes: LineChanges | null;
      readonly replayed: boolean;
    },
  ): LineChanges | null {
    const { next, changes, replayed } = work();
    if (changes === null || (replayed && seenVersion < this.currentVersion)) {
      return null;
    }
    this.assertEditable(seenVersion, scope);
    assertQuotasHold(next);
    this.write(next);
    return changes;
  }

  private assertEditable(
    seenVersion: number,
    { draftOnly }: { readonly draftOnly: boolean },
  ): void {
    assertSeenVersion(this.currentVersion, seenVersion, this.title);
    const { status } = this.standing;
    if (status !== "draft" && !isOnline(status)) {
      throw new EventNotEditableError(this.title, status);
    }
    if (draftOnly && status !== "draft") {
      throw new DraftRequiredError(this.title);
    }
  }

  /** Une saisie de l'équipe. En ligne, l'événement doit rester publiable. */
  private write(content: EventContent): void {
    const missing = isOnline(this.standing.status) ? missingContent(content) : [];
    if (missing.length > 0) {
      throw new EventMustStayPublishableError(this.title, missing);
    }
    this.content = content;
    this.currentVersion += 1;
  }
}
