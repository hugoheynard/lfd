import { EventArchivedError, EventPeriodLeavesOutError } from "../errors/event-errors.js";
import { EventCustomerMissingError } from "../errors/event-order-errors.js";
import { EventApplications, type EventApplication } from "../value-objects/event-applications.js";
import type { EventDate } from "../value-objects/event-date.js";
import type { EventName } from "../value-objects/event-name.js";
import type { EventOrderTerms } from "../value-objects/event-order-terms.js";
import type { EventPeriod } from "../value-objects/event-period.js";
import {
  type EventKind,
  EventPurpose,
  type EventQuoteStanding,
} from "../value-objects/event-purpose.js";
import { EventOrderBook, type EventGesture } from "./event-order-book.js";
import type { EventOrder, EventOrderDetails } from "./event-order.js";
import type { EventDeclaration, EventOrderTermsRecord, EventState } from "./event-state.js";
import { FunctionSheetBook, type SheetDeposit } from "./function-sheet-book.js";
import type { FunctionSheet } from "./function-sheet.js";

/**
 * **Un événement** — ses jours, les applications qu'il concerne, son client, ses
 * commandes et ses fiches de fonction (`documentation/evenements/les-evenements.md`).
 *
 * Il porte ses fiches et ses commandes : chacune tombe un de ses jours. Le rang
 * et le retrait d'une fiche sont ses règles, et la
 * première — « pas de dépôt sur un événement archivé » — s'écrit ici. Un
 * événement archivé ne reçoit plus aucun geste. Rien ne se supprime : un
 * événement et une fiche s'archivent.
 */
export class Event {
  private termsReplaced = false;
  private moved = false;
  private purposeChanged = false;

  private constructor(
    readonly id: string,
    private currentName: EventName,
    private currentPeriod: EventPeriod,
    readonly applications: EventApplications,
    private archived: Date | null,
    readonly createdBy: string,
    readonly createdAt: Date,
    private touched: Date,
    private readonly sheetBook: FunctionSheetBook,
    private currentTerms: EventOrderTermsRecord | null,
    private readonly orderBook: EventOrderBook,
    private currentPurpose: EventPurpose,
  ) {}

  /** Déclare un événement neuf, en vigueur et sans fiche. */
  static declare(declaration: EventDeclaration): Event {
    return new Event(
      declaration.id,
      declaration.name,
      declaration.period,
      declaration.applications,
      null,
      declaration.createdBy,
      declaration.at,
      declaration.at,
      FunctionSheetBook.of(declaration.id, []),
      null,
      EventOrderBook.of([]),
      EventPurpose.unknown,
    );
  }

  static rehydrate(state: EventState): Event {
    return new Event(
      state.id,
      state.name,
      state.period,
      state.applications,
      state.archivedAt,
      state.createdBy,
      state.createdAt,
      state.updatedAt,
      FunctionSheetBook.of(state.id, state.sheets),
      state.orderTerms,
      EventOrderBook.of(state.orders),
      state.purpose,
    );
  }

  get name(): EventName {
    return this.currentName;
  }

  get period(): EventPeriod {
    return this.currentPeriod;
  }

  /**
   * Les jours ont changé depuis le chargement : seulement alors, ils s'écrivent,
   * avec ceux des fiches. Un dépôt de fiche ne ramène pas un événement qu'un
   * autre geste vient de déplacer.
   */
  get isRescheduled(): boolean {
    return this.moved;
  }

  /** Interne ou pour un client, et le devis rattaché. */
  get purpose(): EventPurpose {
    return this.currentPurpose;
  }

  /** Le type ou le devis ont changé depuis le chargement : seulement alors, ils s'écrivent. */
  get isPurposeChanged(): boolean {
    return this.purposeChanged;
  }

  get archivedAt(): Date | null {
    return this.archived;
  }

  get updatedAt(): Date {
    return this.touched;
  }

  /** Le client et le règlement ; `null` tant que personne ne les a posés. */
  get orderTerms(): EventOrderTermsRecord | null {
    return this.currentTerms;
  }

  /**
   * Les termes posés depuis le chargement, seuls à écrire : un renommage ou un
   * dépôt de fiche ne réécrit pas ceux qu'un autre geste vient de remplacer.
   */
  get newOrderTerms(): EventOrderTermsRecord | null {
    return this.termsReplaced ? this.currentTerms : null;
  }

  get activeOrders(): readonly EventOrder[] {
    return this.orderBook.active;
  }

  /** Les commandes à écrire : celles qu'un geste a touchées depuis le chargement. */
  get changedOrders(): readonly EventOrder[] {
    return this.orderBook.changed;
  }

  /** Toutes les fiches, retirées comprises, par rang (une version remplacée partage le sien). */
  get sheets(): readonly FunctionSheet[] {
    return this.sheetBook.all;
  }

  /** Les fiches en vigueur, dans l'ordre de dépôt. */
  get activeSheets(): readonly FunctionSheet[] {
    return this.sheets.filter((sheet) => sheet.isActive);
  }

  concerns(application: EventApplication): boolean {
    return this.applications.includes(application);
  }

  rename(name: EventName, at: Date): void {
    this.assertLive();
    this.currentName = name;
    this.touched = at;
  }

  /**
   * Change les jours. **La durée ne change pas** : l'événement se déplace, ses
   * commandes et ses fiches se décalent d'autant. **La durée change** : chacune
   * garde son jour, et des dates qui en laisseraient une dehors se refusent.
   *
   * @throws {EventArchivedError} l'événement est archivé.
   * @throws {EventPeriodLeavesOutError} une commande ou une fiche resterait dehors.
   */
  reschedule(period: EventPeriod, at: Date): void {
    this.assertLive();
    if (period.equals(this.currentPeriod)) {
      return;
    }
    if (period.hasSameLengthAs(this.currentPeriod)) {
      this.shift(period.start.daysSince(this.currentPeriod.start));
    } else {
      this.assertNothingLeftOut(period);
    }
    this.currentPeriod = period;
    this.moved = true;
    this.touched = at;
  }

  /**
   * @throws {EventArchivedError} l'événement est archivé.
   * @throws {EventCustomerMissingError} son client n'est pas encore enregistré.
   * @throws {EventOrderDayOutsideError} le jour n'est pas un des siens.
   */
  addOrder(id: string, details: EventOrderDetails, gesture: EventGesture): void {
    this.assertLive();
    if (this.currentTerms === null) {
      throw new EventCustomerMissingError(this.currentName.value);
    }
    this.orderBook.add(id, details, gesture, this.currentPeriod);
    this.touched = gesture.at;
  }

  reviseOrder(id: string, details: EventOrderDetails, gesture: EventGesture): void {
    this.assertLive();
    this.orderBook.revise(id, details, gesture, this.currentPeriod);
    this.touched = gesture.at;
  }

  archiveOrder(id: string, gesture: EventGesture): void {
    this.assertLive();
    this.orderBook.archive(id, gesture);
    this.touched = gesture.at;
  }

  /** @throws {EventQuoteLinkedError} un devis est rattaché, et il deviendrait interne. */
  setKind(kind: EventKind, at: Date): void {
    this.changePurpose(() => this.currentPurpose.withKind(kind), at);
  }

  /** Les refus sont ceux de {@link EventPurpose.withQuote}. */
  linkQuote(quote: EventQuoteStanding, at: Date): void {
    const terms = this.currentTerms?.terms ?? null;
    this.changePurpose(() => this.currentPurpose.withQuote(quote, terms), at);
  }

  unlinkQuote(at: Date): void {
    this.changePurpose(() => this.currentPurpose.withoutQuote(), at);
  }

  /**
   * Pose le client et le règlement, d'un bloc : l'ensemble
   * remplace le précédent. Les autres refus sont ceux de
   * {@link EventPurpose.assertAccepts}.
   *
   * @throws {EventArchivedError} l'événement est archivé.
   */
  setOrderTerms(terms: EventOrderTerms, by: string, at: Date): void {
    this.assertLive();
    this.currentPurpose.assertAccepts(terms, this.currentTerms?.terms ?? null);
    this.currentTerms = { terms, updatedBy: by, updatedAt: at };
    this.termsReplaced = true;
    this.touched = at;
  }

  /** Archiver un événement archivé ne change rien. */
  archive(at: Date): void {
    if (this.archived === null) {
      this.archived = at;
      this.touched = at;
    }
  }

  /**
   * Dépose une fiche à la suite des autres. Le rang suit le plus haut déjà
   * donné, retirées comprises : un rang ne se réattribue jamais.
   *
   * @throws {EventArchivedError} l'événement est archivé.
   * @throws {FunctionSheetDayOutsideError} le jour n'est pas de l'événement.
   */
  depositSheet(deposit: SheetDeposit): FunctionSheet {
    this.assertLive();
    const sheet = this.sheetBook.deposit(deposit, this.currentPeriod);
    this.touched = deposit.at;
    return sheet;
  }

  /**
   * Remplace une fiche en vigueur par une version plus récente : l'ancienne
   * s'archive (gardée en base et au stockage), la nouvelle prend son rang et son
   * jour, et dit qui elle remplace. C'est la version en vigueur qui part au dossier.
   *
   * @throws {EventArchivedError} l'événement est archivé.
   * @throws {FunctionSheetNotFoundError} la fiche n'est pas de cet événement.
   * @throws {FunctionSheetRetiredError} la fiche est déjà retirée ou remplacée.
   */
  replaceSheet(replacedId: string, deposit: SheetDeposit): FunctionSheet {
    this.assertLive();
    const sheet = this.sheetBook.replace(replacedId, deposit);
    this.touched = deposit.at;
    return sheet;
  }

  /**
   * @throws {FunctionSheetRetiredError} la fiche est déjà retirée ou remplacée.
   * @throws {FunctionSheetDayOutsideError} le jour n'est pas de l'événement.
   */
  setSheetDay(sheetId: string, day: EventDate, at: Date): void {
    this.assertLive();
    this.sheetBook.setDay(sheetId, day, this.currentPeriod);
    this.touched = at;
  }

  /** Le jour de cette fiche a changé depuis le chargement : il s'écrit. */
  isSheetRedated(sheetId: string): boolean {
    return this.moved || this.sheetBook.isRedated(sheetId);
  }

  /**
   * Retire une fiche (archivage, jamais effacement). Rejoué sur une fiche
   * déjà retirée, le geste ne change rien.
   *
   * @throws {EventArchivedError} l'événement est archivé.
   * @throws {FunctionSheetNotFoundError} la fiche n'est pas de cet événement.
   */
  archiveSheet(sheetId: string, at: Date): void {
    this.assertLive();
    if (this.sheetBook.archive(sheetId, at)) {
      this.touched = at;
    }
  }

  private changePurpose(next: () => EventPurpose, at: Date): void {
    this.assertLive();
    this.currentPurpose = next();
    this.purposeChanged = true;
    this.touched = at;
  }

  private shift(days: number): void {
    this.sheetBook.shift(days);
    this.orderBook.shift(days);
  }

  private assertNothingLeftOut(period: EventPeriod): void {
    const leftOut = [
      ...this.activeOrders.filter((order) => !period.includes(order.day)).map(({ name }) => name),
      ...this.activeSheets
        .filter((sheet) => !period.includes(sheet.day))
        .map(({ fileName }) => fileName),
    ];
    if (leftOut.length > 0) {
      throw new EventPeriodLeavesOutError(leftOut.map((name) => `« ${name} »`));
    }
  }

  private assertLive(): void {
    if (this.archived !== null) {
      throw new EventArchivedError(this.currentName.value);
    }
  }
}
