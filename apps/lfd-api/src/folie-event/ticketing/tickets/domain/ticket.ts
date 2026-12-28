import type { TicketAttendee } from "./ticket-attendee.js";
import { ticketCode } from "./ticket-code.js";
import {
  checkOfferedPrint,
  checkPurchasedPrint,
  checkRegisteredPrint,
  checkRestoredOrigin,
} from "./ticket-issue-checks.js";
import {
  InvalidTicketError,
  PaidTicketNotReturnableError,
  SessionStartedError,
  TicketAlreadyUsedError,
  TicketNotAttributableError,
  TicketNotAttributedError,
} from "./ticket-errors.js";
import {
  MAX_CANCELLATION_NOTE,
  type OfferedTicketInput,
  type PurchasedTicketInput,
  type RegisteredTicketInput,
  type ReissueTarget,
  type TicketCancellationReason,
  type TicketEntryOutcome,
  type TicketSnapshot,
  type TransferTarget,
} from "./ticket-snapshot.js";

export {
  MAX_CANCELLATION_NOTE,
  TICKET_LANGUAGES,
  type OfferedTicketInput,
  type PurchasedTicketInput,
  type RegisteredTicketInput,
  type ReissueTarget,
  type TicketCancellationReason,
  type TicketEntryOutcome,
  type TicketMention,
  type TicketPrint,
  type TicketSnapshot,
  type TicketState,
  type TicketText,
  type TransferTarget,
} from "./ticket-snapshot.js";

/** Ce que l'annulation par l'équipe a fait : la place ne revient qu'avant la séance. */
export interface TeamCancellation {
  readonly seatReturns: boolean;
  /** Le motif tel qu'il est gardé. */
  readonly note: string;
}

const NOT_CANCELLED = {
  reissuedFrom: null,
  reissuedOfferId: null,
  cancelledAt: null,
  cancellationReason: null,
  cancellationNote: null,
  firstEntryAt: null,
  firstEntryPassage: null,
};

/** Un billet naît sans attribution. À part de {@link NOT_CANCELLED} : un billet réémis garde la sienne. */
const UNATTRIBUTED = {
  attendeeName: null,
  attendeeEmail: null,
  attendeeRev: 0,
  guestLinkRev: 0,
};

/** Il naît aussi à qui l'a pris. À part, de même : un report garde le porteur d'un billet donné. */
const NOT_TRANSFERRED = { transferId: null };

/**
 * **Un billet**, une place (`plan-e2.md`, § 5.4). `valid → cancelled` ; un
 * billet annulé garde sa ligne, sa date et son motif. `valid → used` à la
 * porte (`plan-e3.md`, § 6.3) : un billet entré ne se rend ni ne s'annule
 * plus, et garde sa place. Donné à quelqu'un, il passe annulé (motif
 * `transferred`) et un neuf naît (`plan-e6.md`, § 5).
 */
export class Ticket {
  private constructor(private state: TicketSnapshot) {}

  /**
   * Un billet émis par une inscription gratuite.
   *
   * @throws {InvalidTicketError} un code, un prix ou une mention qui ne vont pas.
   */
  static issueForRegistration(input: RegisteredTicketInput): Ticket {
    checkRegisteredPrint(input);
    return new Ticket({
      ...input,
      offerId: null,
      purchaseId: null,
      state: "valid",
      ...UNATTRIBUTED,
      ...NOT_TRANSFERRED,
      ...NOT_CANCELLED,
    });
  }

  /**
   * Un billet offert par l'équipe (`plan-e2.md`, § 5.5) : il porte la mention
   * « invitation » et garde le prix de son tarif, même nul.
   *
   * @throws {InvalidTicketError} un code, un prix ou une mention qui ne vont pas.
   */
  static issueAsOffer(input: OfferedTicketInput): Ticket {
    checkOfferedPrint(input);
    return new Ticket({
      ...input,
      registrationId: null,
      purchaseId: null,
      state: "valid",
      ...UNATTRIBUTED,
      ...NOT_TRANSFERRED,
      ...NOT_CANCELLED,
    });
  }

  /**
   * Un billet émis par une commande payée (`plan-e4.md`, § 5.4) : la mention
   * « payé », le prix figé de sa garde et son taux, imprimés.
   *
   * @throws {InvalidTicketError} un code, un prix, un taux ou une mention qui ne vont pas.
   */
  static issueForPurchase(input: PurchasedTicketInput): Ticket {
    checkPurchasedPrint(input);
    return new Ticket({
      ...input,
      registrationId: null,
      offerId: null,
      state: "valid",
      ...UNATTRIBUTED,
      ...NOT_TRANSFERRED,
      ...NOT_CANCELLED,
    });
  }

  /** Relu de la base ; ses invariants sont aussi tenus par ses contraintes. */
  static restore(snapshot: TicketSnapshot): Ticket {
    ticketCode(snapshot.code);
    if ((snapshot.state === "cancelled") !== (snapshot.cancelledAt !== null)) {
      throw new InvalidTicketError("Un billet annulé, et lui seul, porte sa date d'annulation.");
    }
    checkRestoredOrigin(snapshot);
    // Un billet `used` relu sans son heure d'entrée reste lisible : une
    // version qui ne lit pas encore ces colonnes doit pouvoir le montrer.
    const entered = snapshot.firstEntryAt !== null;
    if (
      entered !== (snapshot.firstEntryPassage !== null) ||
      (entered && snapshot.state !== "used")
    ) {
      throw new InvalidTicketError(
        "Seul un billet entré porte l'heure et le passage de son entrée.",
      );
    }
    return new Ticket(snapshot);
  }

  get id(): string {
    return this.state.id;
  }

  /** `null` : un billet offert, qu'aucun lien d'inscription n'ouvre. */
  get registrationId(): string | null {
    return this.state.registrationId;
  }

  /** Le billet dont il est la réémission (un report, une cession) ; `null` : un billet d'origine. */
  get reissuedFrom(): string | null {
    return this.state.reissuedFrom;
  }

  /** La commande qui l'a émis ; `null` : un billet gratuit ou offert. */
  get purchaseId(): string | null {
    return this.state.purchaseId;
  }

  get legalEntityId(): string {
    return this.state.legalEntityId;
  }

  get sessionId(): string {
    return this.state.sessionId;
  }

  get isValid(): boolean {
    return this.state.state === "valid";
  }

  get isUsed(): boolean {
    return this.state.state === "used";
  }

  /**
   * Le billet passe la porte (`plan-e3.md`, § 2). Un passage est un fait : il
   * n'est jamais refusé, il est classé. Seule la première entrée d'un billet
   * valide le fait passer `used`, à l'heure du serveur.
   *
   * @param at l'heure du `Clock`, jamais celle du téléphone.
   * @param passage le passage qui l'a fait entrer.
   */
  markEntered(at: Date, passage: string): TicketEntryOutcome {
    if (this.isUsed) {
      return "duplicate";
    }
    if (!this.isValid) {
      return "cancelled";
    }
    this.state = { ...this.state, state: "used", firstEntryAt: at, firstEntryPassage: passage };
    return "admitted";
  }

  /**
   * Dit qui vient avec ce billet, ou plus personne en particulier (`null`).
   * L'acheteur ne change pas : ce n'est pas une cession. Une autre personne : le
   * lien de convive de la précédente ne s'ouvre plus.
   *
   * @param samePerson `true` : on corrige le nom de la personne déjà attribuée, le
   *   numéro de personne n'avance pas. `false` : une autre personne vient, même si
   *   elle s'écrit pareil. Absent : on ne l'a pas dit, le même nom et la même
   *   adresse sont la même personne.
   * @returns `false` : c'était déjà cette personne, rien ne change.
   * @throws {TicketNotAttributableError} le billet est annulé ou entré.
   * @throws {TicketNotAttributedError} une correction, et personne à corriger.
   * @throws {InvalidTicketError} une correction sans nom.
   */
  attributeTo(attendee: TicketAttendee | null, samePerson?: boolean): boolean {
    if (this.state.state !== "valid") {
      throw new TicketNotAttributableError(this.state.state);
    }
    if (samePerson === true) {
      this.assertCorrectable(attendee);
    }
    const attendeeName = attendee?.name ?? null;
    const attendeeEmail = attendee?.email ?? null;
    const homonym = samePerson === false && attendee !== null;
    const alike =
      attendeeName === this.state.attendeeName && attendeeEmail === this.state.attendeeEmail;
    if (alike && !homonym) {
      return false;
    }
    const step = samePerson === true ? 0 : 1;
    this.state = {
      ...this.state,
      attendeeName,
      attendeeEmail,
      attendeeRev: this.state.attendeeRev + step,
      guestLinkRev: this.state.guestLinkRev + step,
    };
    return true;
  }

  /**
   * Le convive écrit ou corrige SON nom, par son lien. C'est toujours la même
   * personne, même la première fois : ce qu'elle a déjà répondu reste à elle.
   *
   * @returns `false` : c'était déjà ce nom.
   * @throws {TicketNotAttributableError} le billet est annulé ou entré.
   */
  nameItself({ name }: TicketAttendee): boolean {
    if (this.state.state !== "valid") {
      throw new TicketNotAttributableError(this.state.state);
    }
    if (name === this.state.attendeeName) {
      return false;
    }
    this.state = { ...this.state, attendeeName: name };
    return true;
  }

  /**
   * Refait le lien du convive : le précédent ne s'ouvre plus. Rend le numéro à signer.
   *
   * @throws {TicketNotAttributableError} le billet est annulé ou entré.
   */
  renewGuestLink(): number {
    if (this.state.state !== "valid") {
      throw new TicketNotAttributableError(this.state.state);
    }
    this.state = { ...this.state, guestLinkRev: this.state.guestLinkRev + 1 };
    return this.state.guestLinkRev;
  }

  /**
   * Le porteur rend son billet (« je ne viens plus »).
   *
   * @param startsAt le début de la séance, lu au programme au moment du geste.
   * @returns `false` : déjà annulé, rien ne change — refait, le geste ne fait rien.
   * @throws {TicketAlreadyUsedError} le billet est entré.
   * @throws {PaidTicketNotReturnableError} un billet payé : l'argent ne se rend pas en ligne.
   * @throws {SessionStartedError} la séance a commencé.
   */
  returnByHolder(at: Date, startsAt: Date): boolean {
    this.refuseIfUsed();
    // Rendu en ligne, la place se revendrait et l'argent resterait encaissé
    // (`plan-e4.md`, § 13, point 3) : seule l'équipe annule un billet payé.
    if (this.state.purchaseId !== null) {
      throw new PaidTicketNotReturnableError();
    }
    if (!this.isValid) {
      return false;
    }
    if (at.getTime() >= startsAt.getTime()) {
      throw new SessionStartedError();
    }
    this.cancel(at, "returned_by_holder", null);
    return true;
  }

  /**
   * L'équipe annule le billet, avec un motif (`plan-e2.md`, § 8.2). Permis
   * même la séance commencée ; la place ne revient alors pas à la vente
   * (§ 5.1) : quelqu'un a pu entrer avec, et la soirée est en cours.
   *
   * @param startsAt le début de la séance, lu au programme au moment du geste.
   * @returns `null` : déjà annulé, rien ne change.
   * @throws {InvalidTicketError} un motif vide ou trop long.
   * @throws {TicketAlreadyUsedError} le billet est entré.
   */
  cancelByTeam(at: Date, note: string, startsAt: Date): TeamCancellation | null {
    const motive = note.trim();
    if (motive === "" || motive.length > MAX_CANCELLATION_NOTE) {
      throw new InvalidTicketError(
        `Écrivez pourquoi ce billet est annulé, en ${String(MAX_CANCELLATION_NOTE)} caractères au plus.`,
      );
    }
    this.refuseIfUsed();
    if (!this.isValid) {
      return null;
    }
    this.cancel(at, "cancelled_by_team", motive);
    return { seatReturns: at.getTime() < startsAt.getTime(), note: motive };
  }

  /**
   * La soirée est annulée (`plan-e2.md`, § 7). `false` : déjà annulé, ou déjà
   * entré — un billet entré le reste, il dit qui était là (`plan-e3.md`, § 3).
   */
  cancelWithEvent(at: Date): boolean {
    if (!this.isValid) {
      return false;
    }
    this.cancel(at, "event_cancelled", null);
    return true;
  }

  /**
   * L'équipe rembourse le billet (`plan-e5.md`, § 6.2) : un billet remboursé
   * est un billet annulé. La place revient à la vente avant la séance
   * seulement, comme pour une annulation par l'équipe.
   *
   * @returns `null` : déjà annulé — par l'équipe ou avec sa soirée ; l'argent se rend sans le toucher.
   * @throws {TicketAlreadyUsedError} le billet est entré.
   */
  refund(at: Date, startsAt: Date): { readonly seatReturns: boolean } | null {
    this.refuseIfUsed();
    if (!this.isValid) {
      return null;
    }
    this.cancel(at, "refunded", null);
    return { seatReturns: at.getTime() < startsAt.getTime() };
  }

  /**
   * La séance est reportée (`plan-e5.md`, § 6.3) : ce billet passe annulé
   * (motif `rescheduled`) et un neuf naît à la nouvelle séance, qui le
   * désigne — même porteur, même attribution, tarif, prix, taux et origine (l'offre racine pour
   * un billet offert, `offer_id` étant unique).
   *
   * @returns le billet neuf ; `null` : ce billet n'est plus valide, rien ne change.
   * @throws {InvalidTicketError} le code tiré pour le neuf ne va pas.
   */
  rescheduleTo(target: ReissueTarget, at: Date): Ticket | null {
    if (!this.isValid) {
      return null;
    }
    ticketCode(target.code);
    const before = this.state;
    this.cancel(at, "rescheduled", null);
    return new Ticket({
      ...before,
      ...NOT_CANCELLED,
      id: target.id,
      code: target.code,
      sessionId: target.sessionId,
      offerId: null,
      reissuedFrom: before.id,
      reissuedOfferId: before.offerId ?? before.reissuedOfferId,
      print: { ...before.print, startsAt: target.startsAt, venueName: target.venueName },
      state: "valid",
      issuedAt: at,
    });
  }

  /**
   * Le porteur a donné son billet, et la personne l'a accepté (`plan-e6.md`,
   * § 5) : ce billet passe annulé (motif `transferred`), un neuf naît à son nom.
   * Même séance, tarif, prix et origine : la place et l'argent ne bougent pas.
   * **Sans attribution** : elle disait qui venait avec l'ancien.
   *
   * @returns le billet neuf ; `null` : ce billet n'est plus valide, rien ne change.
   * @throws {InvalidTicketError} le code tiré pour le neuf ne va pas.
   */
  transferTo(target: TransferTarget, at: Date): Ticket | null {
    if (!this.isValid) {
      return null;
    }
    ticketCode(target.code);
    const before = this.state;
    this.cancel(at, "transferred", null);
    return new Ticket({
      ...before,
      ...NOT_CANCELLED,
      ...UNATTRIBUTED,
      id: target.id,
      code: target.code,
      transferId: target.transferId,
      holderName: target.recipient.name,
      holderEmail: target.recipient.email,
      offerId: null,
      reissuedFrom: before.id,
      reissuedOfferId: before.offerId ?? before.reissuedOfferId,
      state: "valid",
      issuedAt: at,
    });
  }

  /**
   * Quelqu'un d'autre a payé cette place (`plan-e6.md`, § 6.4) : ce billet passe
   * annulé (motif `resold`), et n'entre plus. L'acheteur a le sien, d'une autre commande.
   *
   * @returns `false` : ce billet n'est plus valide, rien ne change.
   */
  resell(at: Date): boolean {
    if (!this.isValid) {
      return false;
    }
    this.cancel(at, "resold", null);
    return true;
  }

  snapshot(): TicketSnapshot {
    return this.state;
  }

  /** @throws {TicketAlreadyUsedError} le billet est entré. */
  refuseIfUsed(): void {
    if (this.isUsed) {
      throw new TicketAlreadyUsedError();
    }
  }

  private assertCorrectable(attendee: TicketAttendee | null): void {
    if (this.state.attendeeName === null) {
      throw new TicketNotAttributedError();
    }
    if (attendee === null) {
      throw new InvalidTicketError(
        "Pour corriger le nom, écrivez-le ; pour retirer la personne, n'indiquez pas que c'est la même.",
      );
    }
  }

  private cancel(at: Date, reason: TicketCancellationReason, note: string | null): void {
    this.state = {
      ...this.state,
      state: "cancelled",
      cancelledAt: at,
      cancellationReason: reason,
      cancellationNote: note,
    };
  }
}
