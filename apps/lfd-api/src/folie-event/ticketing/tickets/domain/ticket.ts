import type { Languages, Localized } from "../../../../platform/i18n/localized-text.js";
import { ticketCode } from "./ticket-code.js";
import {
  InvalidTicketError,
  SessionStartedError,
  TicketAlreadyUsedError,
} from "./ticket-errors.js";

/**
 * Les langues d'un texte copié sur un billet : celles des textes publics du
 * programme, recopiées ici parce que la billetterie n'entre pas chez lui
 * ailleurs que par sa porte. Le français fait foi.
 */
export const TICKET_LANGUAGES: Languages<"fr", "fr" | "en"> = { source: "fr", all: ["fr", "en"] };

export type TicketText = Localized<"fr", "fr" | "en">;

/** `valid → used` à la porte, `valid → cancelled` ; un billet entré ne s'annule plus. */
export type TicketState = "valid" | "used" | "cancelled";

/**
 * Ce que l'entrée d'un billet dit à la porte (`plan-e3.md`, § 2) :
 * `admitted`, sa première entrée ; `duplicate`, il était déjà entré ;
 * `cancelled`, il était annulé et le téléphone ne le savait pas.
 */
export type TicketEntryOutcome = "admitted" | "duplicate" | "cancelled";

/** `free` : un billet gratuit pris par une inscription ; `invitation` : offert par l'équipe. */
export type TicketMention = "free" | "invitation";

/**
 * Pourquoi un billet a été annulé : rendu par qui le tient, annulé par
 * l'équipe, ou avec sa soirée. Des valeurs écrites : elles gardent leur nom.
 */
export type TicketCancellationReason =
  "returned_by_holder" | "cancelled_by_team" | "event_cancelled";

/** Le motif que l'équipe écrit en annulant un billet, en caractères au plus. */
export const MAX_CANCELLATION_NOTE = 500;

/**
 * **Ce que le billet doit dire**, copié à son émission (`plan-e2.md`, § 5.6) :
 * la société, le spectacle et sa séance, le lieu, la catégorie, le prix ou la
 * gratuité. Corriger la fiche ensuite ne change pas un billet émis.
 */
export interface TicketPrint {
  readonly legalEntityName: string;
  readonly eventTitle: TicketText;
  readonly startsAt: Date;
  readonly venueName: string | null;
  readonly ticketTypeName: TicketText;
  readonly priceCents: number;
  readonly mention: TicketMention;
}

export interface TicketSnapshot {
  readonly id: string;
  readonly code: string;
  readonly legalEntityId: string;
  readonly eventId: string;
  readonly sessionId: string;
  readonly ticketTypeId: string;
  /** L'inscription qui l'a émis, ou l'offre : l'une ou l'autre, jamais les deux. */
  readonly registrationId: string | null;
  readonly offerId: string | null;
  readonly holderName: string;
  readonly holderEmail: string;
  readonly print: TicketPrint;
  readonly state: TicketState;
  readonly issuedAt: Date;
  readonly cancelledAt: Date | null;
  readonly cancellationReason: TicketCancellationReason | null;
  /** Le motif écrit par l'équipe, seulement quand elle l'a annulé. */
  readonly cancellationNote: string | null;
  /** L'heure du serveur à sa première entrée, et le passage qui l'a faite : seulement s'il est entré. */
  readonly firstEntryAt: Date | null;
  readonly firstEntryPassage: string | null;
}

type IssuedInput = Omit<
  TicketSnapshot,
  | "state"
  | "cancelledAt"
  | "cancellationReason"
  | "cancellationNote"
  | "registrationId"
  | "offerId"
  | "firstEntryAt"
  | "firstEntryPassage"
>;

export type RegisteredTicketInput = IssuedInput & { readonly registrationId: string };

export type OfferedTicketInput = IssuedInput & { readonly offerId: string };

/** Ce que l'annulation par l'équipe a fait : la place ne revient qu'avant la séance. */
export interface TeamCancellation {
  readonly seatReturns: boolean;
  /** Le motif tel qu'il est gardé. */
  readonly note: string;
}

const NOT_CANCELLED = {
  cancelledAt: null,
  cancellationReason: null,
  cancellationNote: null,
  firstEntryAt: null,
  firstEntryPassage: null,
};

/**
 * **Un billet**, une place (`plan-e2.md`, § 5.4). `valid → cancelled` ; un
 * billet annulé garde sa ligne, sa date et son motif. `valid → used` à la
 * porte (`plan-e3.md`, § 6.3) : un billet entré ne se rend ni ne s'annule
 * plus, et garde sa place. `transferred` arrivera avec la cession (E6).
 */
export class Ticket {
  private constructor(private state: TicketSnapshot) {}

  /**
   * Un billet émis par une inscription gratuite.
   *
   * @throws {InvalidTicketError} un code, un prix ou une mention qui ne vont pas.
   */
  static issueForRegistration(input: RegisteredTicketInput): Ticket {
    ticketCode(input.code);
    if (!Number.isSafeInteger(input.print.priceCents) || input.print.priceCents !== 0) {
      throw new InvalidTicketError("Une inscription n'émet que des billets gratuits.");
    }
    if (input.print.mention !== "free") {
      throw new InvalidTicketError("Un billet d'inscription porte la mention « gratuit ».");
    }
    return new Ticket({ ...input, offerId: null, state: "valid", ...NOT_CANCELLED });
  }

  /**
   * Un billet offert par l'équipe (`plan-e2.md`, § 5.5) : il porte la mention
   * « invitation » et garde le prix de son tarif, même nul.
   *
   * @throws {InvalidTicketError} un code, un prix ou une mention qui ne vont pas.
   */
  static issueAsOffer(input: OfferedTicketInput): Ticket {
    ticketCode(input.code);
    if (!Number.isSafeInteger(input.print.priceCents) || input.print.priceCents < 0) {
      throw new InvalidTicketError("Le prix copié sur un billet est un nombre entier de centimes.");
    }
    if (input.print.mention !== "invitation") {
      throw new InvalidTicketError("Un billet offert porte la mention « invitation ».");
    }
    return new Ticket({ ...input, registrationId: null, state: "valid", ...NOT_CANCELLED });
  }

  /** Relu de la base ; ses invariants sont aussi tenus par ses contraintes. */
  static restore(snapshot: TicketSnapshot): Ticket {
    ticketCode(snapshot.code);
    if ((snapshot.state === "cancelled") !== (snapshot.cancelledAt !== null)) {
      throw new InvalidTicketError("Un billet annulé, et lui seul, porte sa date d'annulation.");
    }
    if ((snapshot.registrationId === null) === (snapshot.offerId === null)) {
      throw new InvalidTicketError("Un billet est émis par une inscription ou par une offre.");
    }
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
   * Le porteur rend son billet (« je ne viens plus »).
   *
   * @param startsAt le début de la séance, lu au programme au moment du geste.
   * @returns `false` : déjà annulé, rien ne change — refait, le geste ne fait rien.
   * @throws {TicketAlreadyUsedError} le billet est entré.
   * @throws {SessionStartedError} la séance a commencé.
   */
  returnByHolder(at: Date, startsAt: Date): boolean {
    this.refuseIfUsed();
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

  snapshot(): TicketSnapshot {
    return this.state;
  }

  /** @throws {TicketAlreadyUsedError} le billet est entré. */
  refuseIfUsed(): void {
    if (this.isUsed) {
      throw new TicketAlreadyUsedError();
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
