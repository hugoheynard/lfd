import { ticketCode } from "./ticket-code.js";
import {
  InvalidTicketError,
  PaidTicketNotReturnableError,
  SessionStartedError,
  TicketAlreadyUsedError,
} from "./ticket-errors.js";
import {
  MAX_CANCELLATION_NOTE,
  type OfferedTicketInput,
  type PurchasedTicketInput,
  type RegisteredTicketInput,
  type TicketCancellationReason,
  type TicketEntryOutcome,
  type TicketSnapshot,
} from "./ticket-snapshot.js";

export {
  MAX_CANCELLATION_NOTE,
  TICKET_LANGUAGES,
  type OfferedTicketInput,
  type PurchasedTicketInput,
  type RegisteredTicketInput,
  type TicketCancellationReason,
  type TicketEntryOutcome,
  type TicketMention,
  type TicketPrint,
  type TicketSnapshot,
  type TicketState,
  type TicketText,
} from "./ticket-snapshot.js";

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
    return new Ticket({
      ...input,
      offerId: null,
      purchaseId: null,
      state: "valid",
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
    ticketCode(input.code);
    if (!Number.isSafeInteger(input.print.priceCents) || input.print.priceCents < 0) {
      throw new InvalidTicketError("Le prix copié sur un billet est un nombre entier de centimes.");
    }
    if (input.print.mention !== "invitation") {
      throw new InvalidTicketError("Un billet offert porte la mention « invitation ».");
    }
    return new Ticket({
      ...input,
      registrationId: null,
      purchaseId: null,
      state: "valid",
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
    ticketCode(input.code);
    const { priceCents, vatRatePercent, mention } = input.print;
    if (!Number.isSafeInteger(priceCents) || priceCents < 0) {
      throw new InvalidTicketError("Le prix copié sur un billet est un nombre entier de centimes.");
    }
    if (priceCents > 0 && (vatRatePercent === undefined || vatRatePercent === null)) {
      throw new InvalidTicketError("Un billet payé imprime le taux de TVA de son prix.");
    }
    if (mention !== "paid") {
      throw new InvalidTicketError("Un billet de commande porte la mention « payé ».");
    }
    return new Ticket({
      ...input,
      registrationId: null,
      offerId: null,
      state: "valid",
      ...NOT_CANCELLED,
    });
  }

  /** Relu de la base ; ses invariants sont aussi tenus par ses contraintes. */
  static restore(snapshot: TicketSnapshot): Ticket {
    ticketCode(snapshot.code);
    if ((snapshot.state === "cancelled") !== (snapshot.cancelledAt !== null)) {
      throw new InvalidTicketError("Un billet annulé, et lui seul, porte sa date d'annulation.");
    }
    const origins = [snapshot.registrationId, snapshot.offerId, snapshot.purchaseId];
    if (origins.filter((origin) => origin !== null).length !== 1) {
      throw new InvalidTicketError(
        "Un billet est émis par une inscription, une offre ou une commande, une seule.",
      );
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
