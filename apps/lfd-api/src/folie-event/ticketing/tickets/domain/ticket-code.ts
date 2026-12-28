import {
  isShortCode,
  SHORT_CODE_ALPHABET,
  SHORT_CODE_LENGTH,
} from "../../../../platform/id/short-code.js";
import { InvalidTicketError } from "./ticket-errors.js";

export const TICKET_CODE_ALPHABET = SHORT_CODE_ALPHABET;
export const TICKET_CODE_LENGTH = SHORT_CODE_LENGTH;

/**
 * **Le code court d'un billet** (`plan-e2.md`, § 5.4) : il sert à le retrouver
 * de vive voix, à la porte. Il n'ouvre rien ; l'unicité est tenue en base
 * (`ticket_code_key`).
 *
 * @throws {InvalidTicketError} hors de l'alphabet ou de la longueur.
 */
export function ticketCode(value: string): string {
  if (!isShortCode(value)) {
    throw new InvalidTicketError(
      `Un code de billet fait ${String(TICKET_CODE_LENGTH)} caractères parmi ${TICKET_CODE_ALPHABET}.`,
    );
  }
  return value;
}
