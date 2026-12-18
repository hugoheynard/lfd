import type { TicketSnapshot } from "../ticket.js";

/** Une inscription et ses billets, tels que « mes billets » les montre. */
export interface RegistrationTickets {
  readonly registrationId: string;
  readonly holderName: string;
  readonly language: "fr" | "en";
  readonly tickets: readonly TicketSnapshot[];
}

/** **Les billets d'une inscription**, annulés compris, dans l'ordre de leur émission. */
export abstract class RegistrationTicketsReader {
  /** `null` : aucune inscription ne porte cet identifiant. */
  abstract of(registrationId: string): Promise<RegistrationTickets | null>;
}
