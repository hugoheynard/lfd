import { randomInt } from "node:crypto";

import { Injectable } from "@nestjs/common";

import { TicketCodes } from "../domain/ports/ticket-codes.js";
import { TICKET_CODE_ALPHABET, TICKET_CODE_LENGTH } from "../domain/ticket-code.js";

/** Le tirage par `node:crypto` : un code ne se devine pas à partir du précédent. */
@Injectable()
export class RandomTicketCodes extends TicketCodes {
  next(): string {
    return Array.from({ length: TICKET_CODE_LENGTH }, () =>
      TICKET_CODE_ALPHABET.charAt(randomInt(TICKET_CODE_ALPHABET.length)),
    ).join("");
  }
}
