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
import type { EventTransition, SetAsideReason } from "./event-lifecycle.js";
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
import {
  missingToPublish,
  type CardAccountsReady,
  type PublicationConditions,
} from "./publishability.js";
import { sessionsEdit, ticketTypesEdit } from "./event-edits.js";
import type { SessionInput } from "./session-list.js";
import {
  sessionRescheduled,
  type RescheduleInput,
  type SessionMove,
} from "./session-reschedule.js";
import type { TicketTypeInput } from "./ticket-type-list.js";
import { assertPublishable, cancelled, moved } from "./event-standing.js";
import { DEFAULT_PAYMENT, type PaymentSettingsInput } from "./event-payment.js";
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
  imageRepointed,
  linesReplaced,
} from "./event-editing.js";
import { EventSettings } from "./event-settings.js";
import { fromSnapshot, type EventIdentity, type EventSnapshot } from "./event-snapshot.js";

export type { EventIdentity, EventSnapshot } from "./event-snapshot.js";

/**
 * **Un événement** : ses textes, son lieu, ses séances et ses tarifs. D'une
 * seule société et pour toujours ; pour l'emmener ailleurs, on le copie.
 *
 * Les places prises n'y entrent jamais : chaque vente attendrait alors la
 * personne qui corrige la fiche.
 */
export class Event extends EventSettings {
  private constructor(identity: EventIdentity, state: EventState) {
    super(identity, state);
  }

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
  repointImage(from: string, to: string): boolean {
    return this.follow(imageRepointed(this.state, from, to));
  }

  /** Ce que la publication refuserait maintenant, sans rien changer. */
  publicationGaps(conditions: PublicationConditions): readonly string[] {
    return missingToPublish(this.state.content, conditions);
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
    const copy = newState(copiedContent(this.state.content, to, idsOf(choices)));
    return new Event(identity, { ...copy, partnerLogos: this.state.partnerLogos });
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
}
