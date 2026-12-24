import { SessionStartedError } from "../../tickets/domain/ticket-errors.js";
import type { Ticket } from "../../tickets/domain/ticket.js";
import { holderEmail, holderName, MAX_HOLDER_NAME } from "../../registration/domain/registrant.js";
import { NO_TERMS_OF_USE, type AcceptedTermsOfUse } from "../../terms/domain/accepted-terms.js";
import {
  GiverNameUnreadableError,
  InvalidTransferError,
  TicketNotTransferableError,
  TransferNotAllowedError,
  TransferOfferClosedError,
} from "./transfer-errors.js";

/**
 * Où en est une offre. Des valeurs écrites : elles gardent leur nom. `closed` :
 * jamais acceptée, et son destinataire oublié après la séance.
 */
export type TransferState = "offered" | "accepted" | "withdrawn" | "closed";

/** À qui l'on donne ; les deux ensemble. */
export interface TransferRecipient {
  readonly name: string;
  readonly email: string;
}

export interface TicketTransferSnapshot extends AcceptedTermsOfUse {
  readonly id: string;
  readonly ticketId: string;
  readonly legalEntityId: string;
  readonly eventId: string;
  readonly sessionId: string;
  /** `null` : oublié, l'offre n'a jamais été acceptée. */
  readonly recipient: TransferRecipient | null;
  readonly language: "fr" | "en";
  readonly state: TransferState;
  readonly offeredAt: Date;
  /** Posée si et seulement si l'offre n'est plus vivante. */
  readonly settledAt: Date | null;
}

/** « https:// », « www. », « bonsplans.com » ; « St.Jean » n'en est pas un. */
const LINK = /:\/\/|www\.|\p{L}{2,}\.\p{Ll}{2,}/u;

/** Ce que l'événement permet (`plan-e6.md`, § 6.1). */
export interface TransferPermissions {
  readonly transferAllowed: boolean;
  readonly transferInvitations: boolean;
}

export interface TransferOfferInput {
  readonly id: string;
  readonly ticket: Ticket;
  readonly recipient: TransferRecipient;
  readonly language: "fr" | "en";
  readonly permissions: TransferPermissions;
  /** Le début de la séance, lu au programme au moment du geste. */
  readonly startsAt: Date;
  readonly at: Date;
}

/**
 * **Donner son billet à quelqu'un** (`plan-e6.md`, § 5). L'offre ne touche pas
 * au billet : tant qu'elle n'est pas acceptée, il est au donneur, QR compris, et
 * une adresse mal tapée ne lui fait rien perdre.
 *
 * `offered → accepted | withdrawn | closed`. Tranchée, une offre ne change plus.
 */
export class TicketTransfer {
  private constructor(private state: TicketTransferSnapshot) {}

  /**
   * @throws {TransferNotAllowedError} l'événement ne le permet pas pour ce billet.
   * @throws {TicketAlreadyUsedError} le billet est entré.
   * @throws {TicketNotTransferableError} le billet est annulé.
   * @throws {SessionStartedError} la séance a commencé.
   * @throws {GiverNameUnreadableError} le nom du donneur porte un lien.
   * @throws {InvalidTransferError} un destinataire illisible, ou déjà le porteur.
   */
  static offer(input: TransferOfferInput): TicketTransfer {
    const { ticket, permissions, at } = input;
    const {
      legalEntityId,
      eventId,
      sessionId,
      print,
      holderEmail: own,
      holderName: giver,
    } = ticket.snapshot();
    const invitation = print.mention === "invitation";
    if (!permissions.transferAllowed || (invitation && !permissions.transferInvitations)) {
      throw new TransferNotAllowedError(permissions.transferAllowed && invitation);
    }
    ticket.refuseIfUsed();
    if (!ticket.isValid) {
      throw new TicketNotTransferableError();
    }
    if (at.getTime() >= input.startsAt.getTime()) {
      throw new SessionStartedError();
    }
    if (LINK.test(giver)) {
      throw new GiverNameUnreadableError();
    }
    const recipient = checkedRecipient(input.recipient);
    if (recipient.email === own) {
      throw new InvalidTransferError("Ce billet est déjà à cette adresse : donnez-en une autre.");
    }
    return new TicketTransfer({
      id: input.id,
      ticketId: ticket.id,
      legalEntityId,
      eventId,
      sessionId,
      recipient,
      language: input.language,
      state: "offered",
      offeredAt: at,
      settledAt: null,
      ...NO_TERMS_OF_USE,
    });
  }

  static restore(snapshot: TicketTransferSnapshot): TicketTransfer {
    if ((snapshot.state === "offered") !== (snapshot.settledAt === null)) {
      throw new InvalidTransferError("Une offre tranchée, et elle seule, porte sa date de fin.");
    }
    return new TicketTransfer(snapshot);
  }

  get id(): string {
    return this.state.id;
  }

  get isOffered(): boolean {
    return this.state.state === "offered";
  }

  /** Le donneur reprend son billet. `false` : l'offre était déjà tranchée, rien ne change. */
  withdraw(at: Date): boolean {
    if (!this.isOffered) {
      return false;
    }
    this.state = { ...this.state, state: "withdrawn", settledAt: at };
    return true;
  }

  /**
   * Le destinataire prend le billet : l'ancien meurt, un neuf naît à son nom.
   *
   * @throws {TransferOfferClosedError} l'offre est reprise, ou le billet n'est plus valide.
   * @throws {SessionStartedError} la séance a commencé.
   */
  accept(
    ticket: Ticket,
    issued: { readonly id: string; readonly code: string },
    startsAt: Date,
    at: Date,
    terms: AcceptedTermsOfUse,
  ): Ticket {
    const { recipient } = this.state;
    const giver = ticket.snapshot().holderName;
    if (!this.isOffered || recipient === null || ticket.id !== this.state.ticketId) {
      throw new TransferOfferClosedError(giver);
    }
    if (at.getTime() >= startsAt.getTime()) {
      throw new SessionStartedError();
    }
    const given = ticket.transferTo({ ...issued, transferId: this.id, recipient }, at);
    if (given === null) {
      throw new TransferOfferClosedError(giver);
    }
    this.state = { ...this.state, state: "accepted", settledAt: at, ...terms };
    return given;
  }

  snapshot(): TicketTransferSnapshot {
    return this.state;
  }
}

function checkedRecipient(input: TransferRecipient): TransferRecipient {
  const name = holderName(input.name);
  const email = holderEmail(input.email);
  if (name === null || LINK.test(name)) {
    throw new InvalidTransferError(
      `Donnez le nom de la personne, en ${String(MAX_HOLDER_NAME)} caractères au plus : il figure sur son billet.`,
    );
  }
  if (email === null) {
    throw new InvalidTransferError(
      "Cette adresse e-mail ne se lit pas : vérifiez-la, le lien du billet y sera envoyé.",
    );
  }
  return { name, email };
}
