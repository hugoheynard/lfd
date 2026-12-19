import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { Ticket } from "../../tickets/domain/ticket.js";
import { ticketSnapshotOf } from "../../tickets/infrastructure/ticket.mapper.js";
import {
  PurchaseTicketsReader,
  type PurchaseTickets,
} from "../domain/ports/purchase-tickets.reader.js";

/** Une requête : les billets de la commande et leur ligne de remboursement, s'ils en ont une. */
@Injectable()
export class PrismaPurchaseTicketsReader extends PurchaseTicketsReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async ofPurchase(purchaseId: string, legalEntityId: string): Promise<PurchaseTickets> {
    const rows = await this.prisma.folieEventTicket.findMany({
      where: { purchaseId, legalEntityId },
      include: { refundLine: { select: { decisionId: true } } },
      orderBy: { id: "asc" },
    });
    return {
      tickets: rows.map((row) => Ticket.restore(ticketSnapshotOf(row))),
      refunded: new Set(rows.filter((row) => row.refundLine !== null).map(({ id }) => id)),
    };
  }
}
