import { holderEmail, holderName, MAX_HOLDER_NAME } from "../../registration/domain/registrant.js";
import { InvalidTicketError } from "./ticket-errors.js";

/**
 * **Qui vient avec un billet**, à côté de qui l'a acheté : un nom, et une
 * adresse si on la connaît. Elle n'ouvre aucun droit : le billet, sa commande et
 * son remboursement restent à l'acheteur.
 */
export class TicketAttendee {
  private constructor(
    readonly name: string,
    readonly email: string | null,
  ) {}

  /** @throws {InvalidTicketError} un nom vide ou trop long, une adresse illisible. */
  static of(input: { readonly name: string; readonly email: string | null }): TicketAttendee {
    const name = holderName(input.name);
    if (name === null) {
      throw new InvalidTicketError(
        `Donnez le nom de la personne qui vient, en ${String(MAX_HOLDER_NAME)} caractères au plus.`,
      );
    }
    const email = input.email === null ? null : holderEmail(input.email);
    if (input.email !== null && email === null) {
      throw new InvalidTicketError(
        "Cette adresse e-mail ne se lit pas : corrigez-la, ou laissez-la vide.",
      );
    }
    return new TicketAttendee(name, email);
  }
}
