import type { TicketHolder } from "../../../keys/domain/access-tokens.js";

/**
 * **Qui tient déjà les billets d'une adresse pour une séance** — l'e-mail
 * « vous avez déjà vos billets » donne son lien (`plan-e2.md`, § 5.2).
 */
export abstract class SessionHolderOfAddress {
  /**
   * Le détenteur le plus récent d'un billet valide de cette adresse pour
   * cette séance, dans cette société ; `null` : aucun (le plafond tient alors
   * par des places gardées, sans billet à montrer).
   */
  abstract of(
    legalEntityId: string,
    sessionId: string,
    email: string,
  ): Promise<TicketHolder | null>;
}

/**
 * **Les détenteurs d'une adresse dont une soirée est à venir** — « retrouver
 * mes billets » (`plan-e2.md`, § 6).
 */
export abstract class UpcomingHoldersOfAddress {
  /** Les détenteurs d'un billet valide d'une séance qui commence après `at`, par début. */
  abstract of(email: string, at: Date): Promise<readonly TicketHolder[]>;
}
