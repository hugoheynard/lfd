import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import type { TicketHolder } from "../../keys/domain/access-tokens.js";
import {
  SessionHolderOfAddress,
  UpcomingHoldersOfAddress,
} from "../domain/ports/address-holders.js";
import { holderOfTicket } from "../domain/ticket-holder.js";
import { ticketSnapshotOf } from "./ticket.mapper.js";

/** Au plus autant de soirées dans un e-mail « retrouver mes billets ». */
const MAX_UPCOMING_TICKETS = 200;

/** Un billet valide de l'adresse, dans la séance, sous le mur de la société. */
@Injectable()
export class PrismaSessionHolderOfAddress extends SessionHolderOfAddress {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async of(legalEntityId: string, sessionId: string, email: string): Promise<TicketHolder | null> {
    const row = await this.prisma.folieEventTicket.findFirst({
      where: { legalEntityId, sessionId, holderEmail: email, state: "valid" },
      orderBy: [{ issuedAt: "desc" }, { id: "desc" }],
    });
    return row === null ? null : holderOfTicket(ticketSnapshotOf(row));
  }
}

/** Les billets valides de l'adresse d'une séance à venir, un détenteur par commande ou inscription. */
@Injectable()
export class PrismaUpcomingHoldersOfAddress extends UpcomingHoldersOfAddress {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async of(email: string, at: Date): Promise<readonly TicketHolder[]> {
    const rows = await this.prisma.folieEventTicket.findMany({
      where: { holderEmail: email, state: "valid", printStartsAt: { gt: at } },
      orderBy: [{ printStartsAt: "asc" }, { id: "asc" }],
      take: MAX_UPCOMING_TICKETS,
    });
    const seen = new Map<string, TicketHolder>();
    for (const row of rows) {
      const holder = holderOfTicket(ticketSnapshotOf(row));
      seen.set(`${holder.kind}:${holder.id}`, holder);
    }
    return [...seen.values()];
  }
}
