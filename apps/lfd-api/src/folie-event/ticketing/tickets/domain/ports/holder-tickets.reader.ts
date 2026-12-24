import type { TicketHolder } from "../../../keys/domain/access-tokens.js";
import type { TicketSnapshot } from "../ticket.js";

/**
 * Un détenteur et ses billets — une inscription, une commande, un billet
 * offert ou donné —, tels que « mes billets » les montre et que ses e-mails les citent.
 */
export interface HolderTickets {
  readonly holder: TicketHolder;
  readonly legalEntityId: string;
  readonly eventId: string;
  readonly holderName: string;
  /** L'adresse de ses e-mails : celle de l'inscription, de l'acheteur ou de l'invité. */
  readonly email: string;
  readonly language: "fr" | "en";
  /** Le texte accepté en les prenant, dans sa version ; `null` : aucun. */
  readonly acceptedTermsVersionId: string | null;
  readonly tickets: readonly TicketSnapshot[];
}

/**
 * **Les billets d'un détenteur**, annulés compris, dans l'ordre de leur émission.
 * Ceux qu'il TIENT : un billet que sa commande a payé et qu'il a donné n'y est
 * plus, il est à qui l'a accepté.
 */
export abstract class HolderTicketsReader {
  /** `null` : aucun détenteur de ce genre ne porte cet identifiant. */
  abstract of(holder: TicketHolder): Promise<HolderTickets | null>;
}
