import { InvalidTicketError } from "./ticket-errors.js";

/** Sans 0, O, 1, I ni L : un code se lit à voix haute sans hésiter. */
export const TICKET_CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
export const TICKET_CODE_LENGTH = 8;

const FORMAT = new RegExp(`^[${TICKET_CODE_ALPHABET}]{${String(TICKET_CODE_LENGTH)}}$`, "u");

/**
 * **Le code court d'un billet** (`plan-e2.md`, § 5.4) : il sert à le retrouver
 * de vive voix, à la porte. Il n'ouvre rien ; l'unicité est tenue en base
 * (`ticket_code_key`).
 *
 * @throws {InvalidTicketError} hors de l'alphabet ou de la longueur.
 */
export function ticketCode(value: string): string {
  if (!FORMAT.test(value)) {
    throw new InvalidTicketError(
      `Un code de billet fait ${String(TICKET_CODE_LENGTH)} caractères parmi ${TICKET_CODE_ALPHABET}.`,
    );
  }
  return value;
}
