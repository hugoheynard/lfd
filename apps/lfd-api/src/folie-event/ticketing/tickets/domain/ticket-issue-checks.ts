import { ticketCode } from "./ticket-code.js";
import { InvalidTicketError } from "./ticket-errors.js";
import type {
  OfferedTicketInput,
  PurchasedTicketInput,
  RegisteredTicketInput,
  TicketSnapshot,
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

/**
 * L'origine d'un billet relu (`plan-e5.md`, § 6.3) : une inscription, une
 * offre ou une commande, une seule ; ou aucune, pour un billet réémis d'une
 * offre — `offer_id` est unique, l'offre se lit en remontant `reissuedFrom`.
 * Que la racine soit bien une offre se tient en SQL, pas ici : le domaine ne
 * voit pas l'ancien billet.
 *
 * @throws {InvalidTicketError} deux origines, ou aucune sans billet d'avant.
 */
export function checkRestoredOrigin(snapshot: TicketSnapshot): void {
  const origins = [snapshot.registrationId, snapshot.offerId, snapshot.purchaseId];
  const count = origins.filter((origin) => origin !== null).length;
  const reissued = snapshot.reissuedFrom !== null;
  if (count > 1 || (count === 0 && !reissued)) {
    throw new InvalidTicketError(
      "Un billet est émis par une inscription, une offre ou une commande, une seule.",
    );
  }
  if (snapshot.reissuedFrom === snapshot.id) {
    throw new InvalidTicketError("Un billet ne peut pas être la réémission de lui-même.");
  }
  if (reissued && snapshot.offerId !== null) {
    throw new InvalidTicketError(
      "Un billet réémis d'une offre ne porte plus l'offre : elle reste sur le billet d'origine.",
    );
  }
}
