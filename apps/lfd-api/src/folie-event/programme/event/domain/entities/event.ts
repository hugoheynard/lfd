import { instantToLocal } from "@lfd/contracts";

import { assertSeenVersion } from "../../../shared/domain/seen-version.js";
import {
  DateNotRewritableError,
  DateOfRecurringEventError,
  DraftRequiredError,
  EventMustStayPublishableError,
  EventNotEditableError,
  EventNotPublishableError,
  HandEditedDateError,
} from "../errors/event-errors.js";
import type { LocalizedText } from "../../../shared/domain/localized-text.js";
import { cancellationReason } from "../value-objects/cancellation-reason.js";
import { assertSelectable, idsOf, type EventChoices } from "./event-choices.js";
import {
  assertQuotasHold,
  copiedContent,
  withKeptIds,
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
  DRAFT,
  isOnline,
  standingAfter,
  type EventTransition,
  type SetAsideReason,
  type Standing,
} from "./event-lifecycle.js";
import type { DateOrigin, EventOrigin, ThemeCopy } from "./event-origin.js";
import type { LineChanges } from "./line-changes.js";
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
    private content: EventContent,
    private standing: Standing,
    private currentVersion: number,
    private origin: EventOrigin | null = null,
  ) {}

  static draft(identity: EventIdentity, input: EventDetailsInput, choices: EventChoices): Event {
    assertSelectable(identity.legalEntityId, choices, null);
    const details = checkedDetails(input, idsOf(choices));
    return new Event(identity, { details, sessions: [], ticketTypes: [] }, DRAFT, 1);
  }

  /** Une date d'un rendez-vous : un brouillon complet, qui vit ensuite sa vie. */
  static dateOf(identity: EventIdentity, origin: DateOrigin, content: EventContent): Event {
    assertQuotasHold(content);
    return new Event(identity, content, DRAFT, 1, { ...origin, handEdited: false });
  }

  static rehydrate(row: EventSnapshot): Event {
    const { id, number, legalEntityId, sessions, ticketTypes, version, origin, ...rest } = row;
    const { status, cancellationReason: motive, archiveReason, ...details } = rest;
    return new Event(
      { id, number, legalEntityId },
      { details, sessions, ticketTypes },
      { status, cancellationReason: motive, archiveReason },
      version,
      origin,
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
    // L'adresse n'est pas un réglage copié : la changer seule ne retouche pas la date.
    const byHand = Object.keys(changes).some((key) => key !== "slug");
    this.write({ ...this.content, details }, { byHand });
    return changes;
  }

  /** Remplace la liste des séances, en brouillon seulement ; celle qui manque est archivée. `null` : rien ne change. */
  setSessions(
    inputs: readonly SessionInput[],
    nextId: () => string,
    seenVersion: number,
  ): LineChanges | null {
    const edit = sessionsEdit(this.content, inputs, nextId);
    return this.replaceLines(seenVersion, { draftOnly: true }, edit);
  }

  /** Remplace la liste des tarifs, dans l'ordre donné. `null` : rien ne change. */
  setTicketTypes(
    inputs: readonly TicketTypeInput[],
    nextId: () => string,
    seenVersion: number,
  ): LineChanges | null {
    const edit = ticketTypesEdit(this.content, inputs, nextId);
    return this.replaceLines(seenVersion, { draftOnly: false }, edit);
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

  /** @throws {DateOfRecurringEventError} une date de rendez-vous s'écarte par son calendrier. */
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
    assertSeenVersion(this.currentVersion, seenVersion, this.title);
    this.stand("cancel", { cancellationReason: reason });
    return reason;
  }

  /**
   * Écarte la date de son rendez-vous. Son contenu et son numéro restent.
   *
   * @throws {HandEditedDateError} elle a été retouchée, et personne ne l'a confirmé.
   * @throws {DateNotRewritableError} elle est publiée, suspendue ou annulée.
   */
  setAside(reason: SetAsideReason, { evenIfEdited }: { readonly evenIfEdited: boolean }): void {
    this.assertRewritable();
    if (this.origin?.handEdited === true && !evenIfEdited) {
      throw new HandEditedDateError(this.label);
    }
    this.stand("archive", { archiveReason: reason });
  }

  /** Ranime une date écartée, aux réglages du moment ; retouchée, elle revient telle quelle. */
  bringBack(content: EventContent): void {
    if (this.origin?.handEdited === false) {
      assertQuotasHold(content);
      this.content = withKeptIds(this.content, content);
    }
    this.stand("restore");
  }

  /**
   * Recopie l'affiche et le texte d'un thème. `false` : rien n'a changé, ou la
   * date est retouchée et garde son contenu, ou elle est écartée et le prendra
   * en revenant.
   *
   * @throws {DateNotRewritableError} elle est publiée, suspendue ou annulée.
   */
  takeTheme(
    { themeId, posterUrl, text }: ThemeCopy<LocalizedText>,
    { evenIfEdited }: { readonly evenIfEdited: boolean },
  ): boolean {
    if (this.standing.status === "archived") {
      return false;
    }
    const before = this.content.details;
    const details = { ...before, themeId, posterUrl, text };
    if (detailsChanges(before, details) === null) {
      return false;
    }
    this.assertRewritable();
    if (this.origin?.handEdited === true && !evenIfEdited) {
      return false;
    }
    this.content = { ...this.content, details };
    this.currentVersion += 1;
    return true;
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
      origin: this.origin,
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
    assertSeenVersion(this.currentVersion, seenVersion, this.title);
    if (this.origin !== null && (transition === "archive" || transition === "restore")) {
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
    const next = standingAfter(this.standing, transition, this.title, why);
    check?.();
    this.standing = next;
    this.currentVersion += 1;
  }

  private assertRewritable(): void {
    if (this.standing.status !== "draft") {
      throw new DateNotRewritableError(this.label, this.standing.status);
    }
  }

  private replaceLines(
    seenVersion: number,
    scope: { readonly draftOnly: boolean },
    { next, changes, replayed }: LinesEdit,
  ): LineChanges | null {
    if (changes === null || (replayed && seenVersion < this.currentVersion)) {
      return null;
    }
    this.assertEditable(seenVersion, scope);
    assertQuotasHold(next);
    this.write(next, { byHand: true });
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
  private write(content: EventContent, { byHand }: { readonly byHand: boolean }): void {
    const missing = isOnline(this.standing.status) ? missingContent(content) : [];
    if (missing.length > 0) {
      throw new EventMustStayPublishableError(this.title, missing);
    }
    this.content = content;
    this.origin =
      this.origin === null
        ? null
        : { ...this.origin, handEdited: byHand || this.origin.handEdited };
    this.currentVersion += 1;
  }
}
