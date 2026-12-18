import { instantToLocal } from "@lfd/contracts";

import { assertSeenVersion } from "../../../shared/domain/seen-version.js";
import {
  DateOfRecurringEventError,
  DraftRequiredError,
  EventMustStayPublishableError,
  EventNotEditableError,
  EventNotPublishableError,
} from "../errors/event-errors.js";
import type { LocalizedText } from "../../../shared/domain/localized-text.js";
import { cancellationReason } from "../value-objects/cancellation-reason.js";
import { checkedOfferQuota } from "../value-objects/offer-quota.js";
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
  standingAfter,
  type EventStatus,
  type EventTransition,
  type SetAsideReason,
  type Standing,
} from "./event-lifecycle.js";
import type { DateOrigin, EventOrigin, ThemeCopy } from "./event-origin.js";
import { newState, type EventState } from "./event-state.js";
import {
  dateBroughtBack,
  dateRewritten,
  dateSetAside,
  dateWithTheme,
  type EvenIfEdited,
} from "./recurring-date.js";
import type { LineChanges } from "./line-changes.js";
import {
  assertNoSeatsTaken,
  assertSessionsHoldTaken,
  assertTicketTypesHoldTaken,
  type SeatsInUse,
} from "./seats-in-use.js";
import { missingContent, missingToPublish, type PublicationConditions } from "./publishability.js";
import { sessionsEdit, ticketTypesEdit, type LinesEdit } from "./event-edits.js";
import type { Session, SessionInput } from "./session-list.js";
import type { TicketType, TicketTypeInput } from "./ticket-type-list.js";

export interface EventIdentity {
  readonly id: string;
  /** `EV-2026-0042`, donné à la création et jamais changé. */
  readonly number: string;
  readonly legalEntityId: string;
}

export interface EventSnapshot extends EventIdentity, EventDetails, Standing {
  readonly sessions: readonly Session[];
  readonly ticketTypes: readonly TicketType[];
  /** `null` : un événement isolé. */
  readonly origin: EventOrigin | null;
  /** Le nombre de billets offerts au plus ; `null` : sans quota. */
  readonly offerQuota: number | null;
  readonly version: number;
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
    private state: EventState,
  ) {}

  static draft(identity: EventIdentity, input: EventDetailsInput, choices: EventChoices): Event {
    assertSelectable(identity.legalEntityId, choices, null);
    const details = checkedDetails(input, idsOf(choices));
    return new Event(identity, newState({ details, sessions: [], ticketTypes: [] }));
  }

  /** Une date d'un rendez-vous : un brouillon complet, qui vit ensuite sa vie. */
  static dateOf(identity: EventIdentity, origin: DateOrigin, content: EventContent): Event {
    assertQuotasHold(content);
    return new Event(identity, newState(content, { ...origin, handEdited: false }));
  }

  static rehydrate(row: EventSnapshot): Event {
    const {
      id,
      number,
      legalEntityId,
      sessions,
      ticketTypes,
      version,
      origin,
      offerQuota,
      ...rest
    } = row;
    const { status, cancellationReason: motive, archiveReason, ...details } = rest;
    return new Event(
      { id, number, legalEntityId },
      {
        content: { details, sessions, ticketTypes },
        standing: { status, cancellationReason: motive, archiveReason },
        origin,
        offerQuota,
        version,
      },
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
    return this.state.content.details.title.fr;
  }

  /** Le numéro et le premier jour : les dates d'un rendez-vous ont toutes le même titre. */
  get label(): string {
    const [first] = this.state.content.sessions;
    return first === undefined
      ? this.number
      : `${this.number} (${instantToLocal(first.startsAt).day})`;
  }

  get slug(): string {
    return this.state.content.details.slug;
  }

  get status(): EventStatus {
    return this.state.standing.status;
  }

  get archiveReason(): SetAsideReason | null {
    return this.state.standing.archiveReason;
  }

  get version(): number {
    return this.state.version;
  }

  /** Le jour du calendrier qui l'a créée ; `null` : un événement isolé. */
  get originDay(): string | null {
    return this.state.origin?.day ?? null;
  }

  get handEdited(): boolean {
    return this.state.origin?.handEdited ?? false;
  }

  get theme(): ThemeCopy<LocalizedText> {
    const { themeId, posterUrl, text } = this.state.content.details;
    return { themeId, posterUrl, text };
  }

  get venueId(): string | null {
    return this.state.content.details.venueId;
  }

  /** Corrige textes, affiche, adresse, ouverture, lieu et thème ; en ligne, pas le lieu. `null` : rien ne change. */
  correct(
    input: EventDetailsInput,
    choices: EventChoices,
    seenVersion: number,
  ): EventDetailsChanges | null {
    const before = this.state.content.details;
    const details = checkedDetails(input, idsOf(choices));
    const changes = detailsChanges(before, details);
    if (changes === null) {
      return null;
    }
    this.assertEditable(seenVersion, { draftOnly: changes.venueId !== undefined });
    assertSelectable(this.legalEntityId, choices, before);
    // L'adresse n'est pas un réglage copié : la changer seule ne retouche pas la date.
    const byHand = Object.keys(changes).some((key) => key !== "slug");
    this.write({ ...this.state.content, details }, { byHand });
    return changes;
  }

  /**
   * Remplace la liste des séances, en brouillon seulement ; celle qui manque est
   * archivée. Une séance qui a des places prises reste, à sa capacité au moins.
   * `null` : rien ne change.
   */
  setSessions(
    inputs: readonly SessionInput[],
    nextId: () => string,
    seenVersion: number,
    inUse: SeatsInUse,
  ): LineChanges | null {
    const edit = sessionsEdit(this.state.content, inputs, nextId);
    return this.replaceLines(seenVersion, { draftOnly: true }, edit, (before, next) =>
      assertSessionsHoldTaken(before, next, inUse),
    );
  }

  /**
   * Remplace la liste des tarifs, dans l'ordre donné. Un tarif qui a des places
   * prises reste, à son quota au moins. `null` : rien ne change.
   */
  setTicketTypes(
    inputs: readonly TicketTypeInput[],
    nextId: () => string,
    seenVersion: number,
    inUse: SeatsInUse,
  ): LineChanges | null {
    const edit = ticketTypesEdit(this.state.content, inputs, nextId);
    return this.replaceLines(seenVersion, { draftOnly: false }, edit, (before, next) =>
      assertTicketTypesHoldTaken(before, next, inUse),
    );
  }

  /** Suit une image remplacée à la médiathèque, quel que soit l'état. */
  repointPoster(from: string, to: string): boolean {
    if (this.state.content.details.posterUrl !== from) {
      return false;
    }
    const { content } = this.state;
    this.advance({ content: { ...content, details: { ...content.details, posterUrl: to } } });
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

  /** Repasse en brouillon, pour tout corriger ; jamais avec des places prises. */
  withdraw(seenVersion: number, inUse: SeatsInUse): boolean {
    return this.move("withdraw", seenVersion, () =>
      assertNoSeatsTaken(this.state.content, inUse, this.title),
    );
  }

  pause(seenVersion: number): boolean {
    return this.move("pause", seenVersion);
  }

  /** @throws {DateOfRecurringEventError} une date de rendez-vous s'écarte par son calendrier. */
  archive(seenVersion: number): boolean {
    return this.move("archive", seenVersion);
  }

  restore(seenVersion: number): boolean {
    return this.move("restore", seenVersion);
  }

  /**
   * Règle le quota d'offerts ; permis tant que l'événement n'est ni annulé ni
   * archivé. `false` : c'était déjà ce quota.
   *
   * @throws {InvalidOfferQuotaError} zéro, négatif ou non entier.
   */
  setOfferQuota(value: number | null, seenVersion: number): boolean {
    const quota = checkedOfferQuota(value);
    if (quota === this.state.offerQuota) {
      return false;
    }
    this.assertEditable(seenVersion, { draftOnly: false });
    this.advance({ offerQuota: quota });
    return true;
  }

  /** Annule pour de bon. `null` : déjà annulé pour ce même motif ; sinon, le motif retenu. */
  cancel(why: string, seenVersion: number): string | null {
    const reason = cancellationReason(why);
    if (this.state.standing.cancellationReason === reason) {
      return null;
    }
    assertSeenVersion(this.state.version, seenVersion, this.title);
    this.stand("cancel", { cancellationReason: reason });
    return reason;
  }

  // Les gestes du rendez-vous sur sa date. Leurs règles et leurs refus : `recurring-date.ts`.

  setAside(reason: SetAsideReason, options: EvenIfEdited): void {
    this.state = dateSetAside(this.state, this, reason, options);
  }

  /** `false` : elle disait déjà cela. */
  rewrite(content: EventContent): boolean {
    return this.follow(dateRewritten(this.state, this, content));
  }

  bringBack(content: EventContent): void {
    this.state = dateBroughtBack(this.state, this, content);
  }

  /** `false` : elle garde ce qu'elle dit. */
  takeTheme(theme: ThemeCopy<LocalizedText>, options: EvenIfEdited): boolean {
    return this.follow(dateWithTheme(this.state, this, theme, options));
  }

  /** Un brouillon neuf au même contenu, décalé au jour donné (`copiedContent`). */
  copyFor(identity: EventIdentity, to: CopyTarget, choices: EventChoices): Event {
    assertSelectable(identity.legalEntityId, choices, null);
    return new Event(identity, newState(copiedContent(this.state.content, to, idsOf(choices))));
  }

  toPersistence(): EventSnapshot {
    const { details, sessions, ticketTypes } = this.state.content;
    return {
      ...this.identity,
      ...details,
      sessions,
      ticketTypes,
      ...this.state.standing,
      origin: this.state.origin,
      offerQuota: this.state.offerQuota,
      version: this.state.version,
    };
  }

  private goOnline(
    transition: "publish" | "resume",
    conditions: PublicationConditions,
    seenVersion: number,
  ): boolean {
    return this.move(transition, seenVersion, () => {
      const missing = missingToPublish(this.state.content, conditions);
      if (missing.length > 0) {
        throw new EventNotPublishableError(this.title, missing);
      }
    });
  }

  private move(transition: EventTransition, seenVersion: number, check?: () => void): boolean {
    if (alreadyDone(this.state.standing.status, transition)) {
      return false;
    }
    assertSeenVersion(this.state.version, seenVersion, this.title);
    if (this.state.origin !== null && (transition === "archive" || transition === "restore")) {
      throw new DateOfRecurringEventError(this.label);
    }
    this.stand(transition, {}, check);
    return true;
  }

  private stand(
    transition: EventTransition,
    why: Partial<Omit<Standing, "status">> = {},
    check?: () => void,
  ): void {
    const next = standingAfter(this.state.standing, transition, this.title, why);
    check?.();
    this.advance({ standing: next });
  }

  private follow(next: EventState | null): boolean {
    this.state = next ?? this.state;
    return next !== null;
  }

  private advance(change: Partial<Omit<EventState, "version">>): void {
    this.state = { ...this.state, ...change, version: this.state.version + 1 };
  }

  private replaceLines(
    seenVersion: number,
    scope: { readonly draftOnly: boolean },
    { next, changes, replayed }: LinesEdit,
    holdTaken: (before: EventContent, next: EventContent) => void,
  ): LineChanges | null {
    if (changes === null || (replayed && seenVersion < this.state.version)) {
      return null;
    }
    this.assertEditable(seenVersion, scope);
    holdTaken(this.state.content, next);
    assertQuotasHold(next);
    this.write(next, { byHand: true });
    return changes;
  }

  private assertEditable(
    seenVersion: number,
    { draftOnly }: { readonly draftOnly: boolean },
  ): void {
    assertSeenVersion(this.state.version, seenVersion, this.title);
    const { status } = this.state.standing;
    if (status !== "draft" && !isOnline(status)) {
      throw new EventNotEditableError(this.title, status);
    }
    if (draftOnly && status !== "draft") {
      throw new DraftRequiredError(this.title);
    }
  }

  /** Une saisie de l'équipe. En ligne, l'événement doit rester publiable. */
  private write(content: EventContent, { byHand }: { readonly byHand: boolean }): void {
    const missing = isOnline(this.state.standing.status) ? missingContent(content) : [];
    if (missing.length > 0) {
      throw new EventMustStayPublishableError(this.title, missing);
    }
    const { origin } = this.state;
    this.advance({
      content,
      origin: origin === null ? null : { ...origin, handEdited: byHand || origin.handEdited },
    });
  }
}
