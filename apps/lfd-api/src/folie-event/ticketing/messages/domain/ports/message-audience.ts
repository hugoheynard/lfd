import type { TicketSnapshot } from "../../../tickets/domain/ticket.js";

export interface AudienceCount {
  readonly addresses: number;
  readonly inEnglish: number;
}

/** Quelqu'un à qui écrire, et l'un de ses billets. */
export interface MessageRecipient {
  readonly email: string;
  readonly language: "fr" | "en";
  /** Son empreinte SHA-256, qui le désigne au suivi sans dire son adresse. */
  readonly addressPrint: string;
  readonly ticket: TicketSnapshot;
}

export interface MessageTarget {
  readonly id: string;
  readonly legalEntityId: string;
  readonly sessionId: string;
}

/**
 * **À qui un message part** : chaque adresse qui tient un billet valide ou entré
 * de la séance, une fois, le nouveau porteur d'un billet donné compris. Qui a
 * rendu, donné ou revendu le sien n'y est plus.
 */
export abstract class MessageAudience {
  abstract count(sessionId: string, legalEntityId: string): Promise<AudienceCount>;

  /** Ceux que ce message n'a pas encore servis. Vide : l'envoi est fini. */
  abstract next(message: MessageTarget, limit: number): Promise<readonly MessageRecipient[]>;

  abstract markServed(
    messageId: string,
    recipients: readonly MessageRecipient[],
    at: Date,
  ): Promise<void>;
}
