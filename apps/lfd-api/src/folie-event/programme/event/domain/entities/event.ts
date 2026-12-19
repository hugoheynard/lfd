import { instantToLocal } from "@lfd/contracts";

import type { LocalizedText } from "../../../shared/domain/localized-text.js";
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
  type EventDetailsChanges,
  type EventDetailsInput,
} from "./event-details.js";
import { type EventStatus, type EventTransition, type SetAsideReason } from "./event-lifecycle.js";
import type { DateOrigin, ThemeCopy } from "./event-origin.js";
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
import type { CardAccountsReady, PublicationConditions } from "./publishability.js";
import { sessionsEdit, ticketTypesEdit } from "./event-edits.js";
import type { SessionInput } from "./session-list.js";
import {
  sessionRescheduled,
  type RescheduleInput,
  type SessionMove,
} from "./session-reschedule.js";
import type { TicketTypeInput } from "./ticket-type-list.js";
import { assertPublishable, cancelled, moved } from "./event-standing.js";
import {
  DEFAULT_PAYMENT,
  type PaymentSettings,
  type PaymentSettingsInput,
} from "./event-payment.js";
import {
  paymentSet,
  priceStepsSet,
  type LadderEdit,
  type PriceChange,
  type SaidChange,
} from "./event-pricing.js";
import {
  DRAFT_OR_ONLINE,
  DRAFT_ONLY,
  detailsCorrected,
  buyerRefundSet,
  offerQuotaSet,
  posterRepointed,
  linesReplaced,
} from "./event-editing.js";
import {
  fromSnapshot,
  toSnapshot,
  type EventIdentity,
  type EventSnapshot,
} from "./event-snapshot.js";

export type { EventIdentity, EventSnapshot } from "./event-snapshot.js";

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
    return new Event(
      identity,
      newState({ details, sessions: [], ticketTypes: [], payment: DEFAULT_PAYMENT }),
    );
  }

  /** Une date d'un rendez-vous : un brouillon complet, qui vit ensuite sa vie. */
  static dateOf(identity: EventIdentity, origin: DateOrigin, content: EventContent): Event {
    assertQuotasHold(content);
    return new Event(identity, newState(content, { ...origin, handEdited: false }));
  }

  static rehydrate(row: EventSnapshot): Event {
    const { identity, state } = fromSnapshot(row);
    return new Event(identity, state);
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
    const correction = detailsCorrected(this.state, this, input, choices, seenVersion);
    this.state = correction?.state ?? this.state;
    return correction?.changes ?? null;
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
    const next = linesReplaced(
      this.state,
      seenVersion,
      this.title,
      DRAFT_ONLY,
      edit,
      (before, after) => assertSessionsHoldTaken(before, after, inUse),
      null,
    );
    return this.follow(next) ? edit.changes : null;
  }

  /**
   * Remplace la liste des tarifs, dans l'ordre donné. Un tarif qui a des places
   * prises reste, à son quota au moins. En ligne, un payant demande un compte
   * prêt, comme à la publication (`publishability.ts`). `null` : rien ne change.
   */
  setTicketTypes(
    inputs: readonly TicketTypeInput[],
    nextId: () => string,
    seenVersion: number,
    inUse: SeatsInUse,
    cardAccountsReady: CardAccountsReady,
  ): LineChanges | null {
    const edit = ticketTypesEdit(this.state.content, inputs, nextId);
    const next = linesReplaced(
      this.state,
      seenVersion,
      this.title,
      DRAFT_OR_ONLINE,
      edit,
      (before, after) => assertTicketTypesHoldTaken(before, after, inUse),
      cardAccountsReady,
    );
    return this.follow(next) ? edit.changes : null;
  }

  get payment(): PaymentSettings {
    return this.state.content.payment;
  }

  /** Règle comment l'événement se paie (`event-pricing.ts`). `null` : rien ne change. */
  setPayment(
    input: PaymentSettingsInput,
    seenVersion: number,
    cardAccountsReady: CardAccountsReady,
  ): SaidChange<string> | null {
    const next = paymentSet(this.state, input, seenVersion, this.title, cardAccountsReady);
    this.state = next?.state ?? this.state;
    return next?.change ?? null;
  }

  /** Règle l'échelle de prix d'un tarif (`event-pricing.ts`). `null` : rien ne change. */
  setPriceSteps(
    edit: LadderEdit,
    nextId: () => string,
    seenVersion: number,
    cardAccountsReady: CardAccountsReady,
  ): PriceChange | null {
    const { state, title } = this;
    const next = priceStepsSet(state, edit, nextId, seenVersion, title, cardAccountsReady);
    this.state = next?.state ?? this.state;
    return next?.change ?? null;
  }

  /** Suit une image remplacée à la médiathèque, quel que soit l'état. */
  repointPoster(from: string, to: string): boolean {
    return this.follow(posterRepointed(this.state, from, to));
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
    return this.follow(offerQuotaSet(this.state, value, seenVersion, this.title));
  }

  /**
   * Règle jusqu'à quand l'acheteur peut demander un remboursement ; mêmes
   * conditions que le quota d'offerts. `false` : c'était déjà ce délai.
   *
   * @throws {InvalidBuyerRefundHoursError} négatif, non entier ou au-delà de trente jours.
   */
  setBuyerRefundHours(value: number | null, seenVersion: number): boolean {
    return this.follow(buyerRefundSet(this.state, value, seenVersion, this.title));
  }

  /** Reporte une séance (`session-reschedule.ts`). `null` : elle est déjà reportée. */
  rescheduleSession(
    input: RescheduleInput,
    newId: () => string,
    seenVersion: number,
    at: Date,
  ): SessionMove | null {
    const next = sessionRescheduled(this.state, this, input, newId, seenVersion, at);
    this.state = next?.state ?? this.state;
    return next?.move ?? null;
  }

  /** Annule pour de bon. `null` : déjà annulé pour ce même motif ; sinon, le motif retenu. */
  cancel(why: string, seenVersion: number): string | null {
    const reason = cancellationReason(why);
    const next = cancelled(this.state, reason, seenVersion, this.title);
    return this.follow(next) ? reason : null;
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
    return toSnapshot(this.identity, this.state);
  }

  private goOnline(
    transition: "publish" | "resume",
    conditions: PublicationConditions,
    seenVersion: number,
  ): boolean {
    return this.move(transition, seenVersion, () =>
      assertPublishable(this.state, conditions, this.title),
    );
  }

  private move(transition: EventTransition, seenVersion: number, check?: () => void): boolean {
    return this.follow(moved(this.state, transition, seenVersion, this, check));
  }

  private follow(next: EventState | null): boolean {
    this.state = next ?? this.state;
    return next !== null;
  }
}
