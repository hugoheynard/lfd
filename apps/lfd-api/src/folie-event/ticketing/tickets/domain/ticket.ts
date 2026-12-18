import type { Languages, Localized } from "../../../../platform/i18n/localized-text.js";
import { ticketCode } from "./ticket-code.js";
import { InvalidTicketError, SessionStartedError } from "./ticket-errors.js";

/**
 * Les langues d'un texte copié sur un billet : celles des textes publics du
 * programme, recopiées ici parce que la billetterie n'entre pas chez lui
 * ailleurs que par sa porte. Le français fait foi.
 */
export const TICKET_LANGUAGES: Languages<"fr", "fr" | "en"> = { source: "fr", all: ["fr", "en"] };

export type TicketText = Localized<"fr", "fr" | "en">;

export type TicketState = "valid" | "cancelled";

/** `free` : un billet gratuit pris par une inscription ; `invitation` : offert (E2.4). */
export type TicketMention = "free" | "invitation";

/** Pourquoi un billet a été annulé. Des valeurs écrites : elles gardent leur nom. */
export type TicketCancellationReason = "returned_by_holder";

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
  readonly registrationId: string;
  readonly holderName: string;
  readonly holderEmail: string;
  readonly print: TicketPrint;
  readonly state: TicketState;
  readonly issuedAt: Date;
  readonly cancelledAt: Date | null;
  readonly cancellationReason: TicketCancellationReason | null;
}

export type RegisteredTicketInput = Omit<
  TicketSnapshot,
  "state" | "cancelledAt" | "cancellationReason"
>;

/**
 * **Un billet**, une place (`plan-e2.md`, § 5.4). `valid → cancelled` ; un
 * billet annulé garde sa ligne, sa date et son motif. `used` arrivera avec la
 * porte (E3), `transferred` avec la cession (E6).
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
    return new Ticket({ ...input, state: "valid", cancelledAt: null, cancellationReason: null });
  }

  /** Relu de la base ; ses invariants sont aussi tenus par ses contraintes. */
  static restore(snapshot: TicketSnapshot): Ticket {
    ticketCode(snapshot.code);
    if ((snapshot.state === "cancelled") !== (snapshot.cancelledAt !== null)) {
      throw new InvalidTicketError("Un billet annulé, et lui seul, porte sa date d'annulation.");
    }
    return new Ticket(snapshot);
  }

  get id(): string {
    return this.state.id;
  }

  get registrationId(): string {
    return this.state.registrationId;
  }

  get sessionId(): string {
    return this.state.sessionId;
  }

  get isValid(): boolean {
    return this.state.state === "valid";
  }

  /**
   * Le porteur rend son billet (« je ne viens plus »).
   *
   * @param startsAt le début de la séance, lu au programme au moment du geste.
   * @returns `false` : déjà annulé, rien ne change — refait, le geste ne fait rien.
   * @throws {SessionStartedError} la séance a commencé.
   */
  returnByHolder(at: Date, startsAt: Date): boolean {
    if (!this.isValid) {
      return false;
    }
    if (at.getTime() >= startsAt.getTime()) {
      throw new SessionStartedError();
    }
    this.state = {
      ...this.state,
      state: "cancelled",
      cancelledAt: at,
      cancellationReason: "returned_by_holder",
    };
    return true;
  }

  snapshot(): TicketSnapshot {
    return this.state;
  }
}
