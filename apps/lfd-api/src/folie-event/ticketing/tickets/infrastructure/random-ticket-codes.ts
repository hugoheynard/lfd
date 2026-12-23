import { Injectable } from "@nestjs/common";

import { randomShortCode } from "../../../../platform/id/random-short-code.js";
import { TicketCodes } from "../domain/ports/ticket-codes.js";

@Injectable()
export class RandomTicketCodes extends TicketCodes {
  next(): string {
    return randomShortCode();
  }
}
