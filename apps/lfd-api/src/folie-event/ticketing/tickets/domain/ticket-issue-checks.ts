import { ticketCode } from "./ticket-code.js";
import { InvalidTicketError } from "./ticket-errors.js";
import type {
  OfferedTicketInput,
  PurchasedTicketInput,
  RegisteredTicketInput,
} from "./ticket-snapshot.js";

/**
 * Ce que chaque origine exige du billet qu'elle émet : son code, son prix et
 * sa mention imprimés. Les factories de `Ticket` les appellent avant de naître.
 */

/** @throws {InvalidTicketError} un code, un prix ou une mention qui ne vont pas. */
export function checkRegisteredPrint(input: RegisteredTicketInput): void {
  ticketCode(input.code);
  if (!Number.isSafeInteger(input.print.priceCents) || input.print.priceCents !== 0) {
    throw new InvalidTicketError("Une inscription n'émet que des billets gratuits.");
  }
  if (input.print.mention !== "free") {
    throw new InvalidTicketError("Un billet d'inscription porte la mention « gratuit ».");
  }
}

/** @throws {InvalidTicketError} un code, un prix ou une mention qui ne vont pas. */
export function checkOfferedPrint(input: OfferedTicketInput): void {
  ticketCode(input.code);
  if (!Number.isSafeInteger(input.print.priceCents) || input.print.priceCents < 0) {
    throw new InvalidTicketError("Le prix copié sur un billet est un nombre entier de centimes.");
  }
  if (input.print.mention !== "invitation") {
    throw new InvalidTicketError("Un billet offert porte la mention « invitation ».");
  }
}

/** @throws {InvalidTicketError} un code, un prix, un taux ou une mention qui ne vont pas. */
export function checkPurchasedPrint(input: PurchasedTicketInput): void {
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
}
