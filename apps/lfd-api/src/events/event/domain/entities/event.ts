import { EventArchivedError } from "../errors/event-errors.js";
import { EventCustomerMissingError } from "../errors/event-order-errors.js";
import { EventApplications, type EventApplication } from "../value-objects/event-applications.js";
import type { EventContact } from "../value-objects/event-contact.js";
import type { EventDate } from "../value-objects/event-date.js";
import type { EventName } from "../value-objects/event-name.js";
import type { EventOrderTerms } from "../value-objects/event-order-terms.js";
import type { EventPeriod } from "../value-objects/event-period.js";
import {
  type EventKind,
  EventPurpose,
  type EventQuoteStanding,
} from "../value-objects/event-purpose.js";
import { moveEventContents } from "./event-contents-days.js";
import { EventCustomerFile } from "./event-customer-file.js";
import type { EventLinesEdit } from "./event-line-book.js";
import {
  assertNoneOpen,
  EventOrderBook,
  type EventGesture,
  type LivePurchaseOrder,
  type OpenSupplyOrder,
} from "./event-order-book.js";
import type { EventOrder, EventOrderDetails } from "./event-order.js";
import { EventOrganizer, type OrganizingEntity } from "./event-organizer.js";
import type {
  EventContactRecord,
  EventDeclaration,
  EventOrderTermsRecord,
  EventState,
} from "./event-state.js";
import { FunctionSheetBook, type SheetDeposit } from "./function-sheet-book.js";
import type { FunctionSheet } from "./function-sheet.js";

/**
 * **Un événement** — ses jours, les applications qu'il concerne, son client, ses
 * commandes et ses fiches de fonction (`documentation/evenements/les-evenements.md`).
 *
 * Il porte ses fiches et ses commandes : chacune tombe un de ses jours. Le rang
 * et le retrait d'une fiche sont ses règles, et la
 * première — « pas de dépôt sur un événement archivé » — s'écrit ici. Un
 * événement archivé ne reçoit plus aucun geste, sauf l'effacement du client
 * sans compte et des adresses où le livrer. Rien d'autre ne se supprime : un
 * événement et une fiche s'archivent.
 */
export class Event {
  private moved = false;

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
    private readonly orderBook: EventOrderBook,
    private readonly customer: EventCustomerFile,
    /** L'entité qui organise ; elle change par {@link setOrganizer}. */
    readonly organizer: EventOrganizer,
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
      EventOrderBook.of([]),
      new EventCustomerFile(EventPurpose.unknown, null, null),
      new EventOrganizer(null),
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
      EventOrderBook.of(state.orders),
      new EventCustomerFile(state.purpose, state.orderTerms, state.contact),
      new EventOrganizer(state.organizerId),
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
    return this.customer.purpose;
  }

  /** Le type ou le devis ont changé depuis le chargement : seulement alors, ils s'écrivent. */
  get isPurposeChanged(): boolean {
    return this.customer.isPurposeChanged;
  }

  get archivedAt(): Date | null {
    return this.archived;
  }

  get updatedAt(): Date {
    return this.touched;
  }

  /** Le client enregistré et le règlement ; `null` tant que personne ne les a posés. */
  get orderTerms(): EventOrderTermsRecord | null {
    return this.customer.terms;
  }

  /**
   * Les termes posés depuis le chargement, seuls à écrire : un renommage ou un
   * dépôt de fiche ne réécrit pas ceux qu'un autre geste vient de remplacer.
   */
  get newOrderTerms(): EventOrderTermsRecord | null {
    return this.customer.isTermsChanged ? this.customer.terms : null;
  }

  /** Les termes ont laissé la place à un client sans compte : leur ligne s'efface. */
  get hasDroppedOrderTerms(): boolean {
    return this.customer.isTermsChanged && this.customer.terms === null;
  }

  /** Le client sans compte ; `null` s'il n'y en a pas. */
  get contact(): EventContactRecord | null {
    return this.customer.contact;
  }

  /** Le contact posé depuis le chargement, seul à écrire. */
  get newContact(): EventContactRecord | null {
    return this.customer.isContactChanged ? this.customer.contact : null;
  }

  /** Le contact a été retiré : sa ligne s'efface pour de bon, c'est une donnée personnelle. */
  get hasDroppedContact(): boolean {
    return this.customer.isContactChanged && this.customer.contact === null;
  }

  get activeOrders(): readonly EventOrder[] {
    return this.orderBook.active;
  }

  /** Les commandes à écrire : celles qu'un geste a touchées depuis le chargement. */
  get changedOrders(): readonly EventOrder[] {
    return this.orderBook.changed;
  }

  /** Les commandes dont les lignes s'écrivent, sans réécrire la commande elle-même. */
  get relinedOrders(): readonly EventOrder[] {
    return this.orderBook.relined;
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
   * Change les jours ; ses commandes et ses fiches suivent {@link moveEventContents}.
   * L'allonger ou le raccourcir laisse à chaque commande son jour : `open` ne l'empêche pas.
   *
   * @throws {EventArchivedError} l'événement est archivé.
   * @throws {EventSupplyOrderOpenError} ses commandes changeraient de jour, et l'atelier en
   *   prépare une.
   */
  reschedule(period: EventPeriod, at: Date, open: readonly OpenSupplyOrder[] = []): void {
    this.assertLive();
    if (period.equals(this.currentPeriod)) {
      return;
    }
    if (period.hasSameLengthAs(this.currentPeriod)) {
      assertNoneOpen("move_event", open);
    }
    moveEventContents(this.currentPeriod, period, this.orderBook, this.sheetBook);
    this.currentPeriod = period;
    this.moved = true;
    this.touched = at;
  }

  /**
   * @throws {EventArchivedError} l'événement est archivé.
   * @throws {EventCustomerMissingError} il n'a ni client enregistré, ni client sans compte.
   * @throws {EventOrderDayOutsideError} le jour n'est pas un des siens.
   */
  addOrder(id: string, details: EventOrderDetails, gesture: EventGesture): void {
    this.assertLive();
    if (!this.customer.isKnown) {
      throw new EventCustomerMissingError(this.currentName.value);
    }
    this.orderBook.add(id, details, gesture, this.currentPeriod);
    this.touched = gesture.at;
  }

  /** Les autres refus sont ceux de {@link EventOrderBook.revise}. */
  reviseOrder(
    id: string,
    details: EventOrderDetails,
    gesture: EventGesture,
    open: readonly OpenSupplyOrder[] = [],
  ): void {
    this.assertLive();
    this.orderBook.revise(id, details, gesture, this.currentPeriod, open);
    this.touched = gesture.at;
  }

  /**
   * Enregistre les lignes d'une commande, d'un bloc. Les autres refus sont ceux
   * de {@link EventLineBook.replace}.
   *
   * @throws {EventArchivedError} l'événement est archivé.
   * @throws {EventOrderNotFoundError} la commande n'est pas d'ici, ou est retirée.
   */
  setOrderLines(id: string, edit: EventLinesEdit, gesture: EventGesture): void {
    this.assertLive();
    this.orderBook.setLines(id, edit, gesture);
    this.touched = gesture.at;
  }

  /**
   * La commande dont un bon va partir.
   *
   * @throws {EventArchivedError} l'événement est archivé.
   * @throws {EventOrderNotFoundError} la commande n'est pas d'ici, ou est retirée.
   */
  orderToSupply(id: string): EventOrder {
    this.assertLive();
    return this.orderBook.findActive(id);
  }

  /** Une commande de l'événement, retirée comprise. Refus : {@link EventOrderBook.held}. */
  heldOrder(id: string): EventOrder {
    return this.orderBook.held(id);
  }

  /** Les refus sont ceux de {@link EventOrderBook.archive}. */
  archiveOrder(
    id: string,
    gesture: EventGesture,
    inForce: readonly LivePurchaseOrder[],
    open: readonly OpenSupplyOrder[] = [],
  ): void {
    this.assertLive();
    this.orderBook.archive(id, gesture, inForce, open);
    this.touched = gesture.at;
  }

  /** Les refus sont ceux de {@link EventCustomerFile.setKind}. */
  setKind(kind: EventKind, at: Date): void {
    this.assertLive();
    this.customer.setKind(kind);
    this.touched = at;
  }

  /** Les autres refus sont ceux de {@link EventOrganizer.choose}. */
  setOrganizer(entity: OrganizingEntity | null, at: Date): void {
    this.assertLive();
    if (this.organizer.choose(entity)) {
      this.touched = at;
    }
  }

  /** Les refus sont ceux de {@link EventCustomerFile.linkQuote}. */
  linkQuote(quote: EventQuoteStanding, at: Date): void {
    this.assertLive();
    this.customer.linkQuote(quote);
    this.touched = at;
  }

  unlinkQuote(at: Date): void {
    this.assertLive();
    this.customer.unlinkQuote();
    this.touched = at;
  }

  /**
   * Pose le client et le règlement, d'un bloc : l'ensemble
   * remplace le précédent, client sans compte compris. Les autres refus sont ceux de
   * {@link EventPurpose.assertAccepts}. L'adresse d'une commande en vigueur reste
   * alors, elle se livre encore ; celle d'une commande retirée s'efface avec lui.
   *
   * @throws {EventArchivedError} l'événement est archivé.
   */
  setOrderTerms(terms: EventOrderTerms, by: string, at: Date): void {
    this.assertLive();
    this.customer.setTerms(terms, by, at);
    if (this.hasDroppedContact) {
      this.orderBook.eraseAddresses("retired", at);
    }
    this.touched = at;
  }

  /**
   * Note un client sans compte, à la place du client enregistré et de son
   * règlement. Les autres refus sont ceux de {@link EventCustomerFile.setContact}.
   *
   * @throws {EventArchivedError} l'événement est archivé.
   */
  setContact(contact: EventContact, by: string, at: Date): void {
    this.assertLive();
    this.customer.setContact(contact, by, at);
    this.touched = at;
  }

  /**
   * Efface le client sans compte ; les commandes restent. Admis sur un événement
   * archivé, seul geste à l'être : une donnée personnelle doit pouvoir s'effacer.
   * L'adresse de toutes les livraisons part avec lui, même au rejeu. Avec un client
   * enregistré à côté, c'est lui qu'on garde : la règle est celle de {@link setOrderTerms}.
   */
  removeContact(at: Date): void {
    const removed = this.customer.removeContact();
    const scope = this.customer.terms === null ? "all" : "retired";
    if (this.orderBook.eraseAddresses(scope, at) || removed) {
      this.touched = at;
    }
  }

  /**
   * Archiver un événement archivé ne change rien.
   *
   * @throws {EventSupplyOrderOpenError} l'atelier prépare encore une de ses commandes.
   */
  archive(at: Date, open: readonly OpenSupplyOrder[] = []): void {
    if (this.archived === null) {
      assertNoneOpen("archive_event", open);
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

  private assertLive(): void {
    if (this.archived !== null) {
      throw new EventArchivedError(this.currentName.value);
    }
  }
}
