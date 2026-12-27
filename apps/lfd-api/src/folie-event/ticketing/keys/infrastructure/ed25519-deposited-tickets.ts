import { Injectable } from "@nestjs/common";

import { DepositedTickets } from "../domain/ports/deposited-tickets.js";
import { kidOf, verifiedTicket } from "./ed25519-qr.js";
import { TicketQrKeys } from "./key-material.js";

@Injectable()
export class Ed25519DepositedTickets extends DepositedTickets {
  constructor(private readonly keys: TicketQrKeys) {
    super();
  }

  async designatedBy(qrs: readonly string[]): Promise<ReadonlyMap<string, string | null>> {
    if (qrs.length === 0) {
      return new Map();
    }
    const kids = new Set(qrs.flatMap((qr) => kidOf(qr) ?? []));
    const keys = await this.keys.depositQrKeys([...kids]);
    return new Map(qrs.map((qr) => [qr, verifiedTicket(qr, keys)]));
  }
}
