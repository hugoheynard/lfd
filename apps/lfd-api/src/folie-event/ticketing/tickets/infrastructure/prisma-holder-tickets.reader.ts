import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import type { TicketHolder } from "../../keys/domain/access-tokens.js";
import { HolderTicketsReader, type HolderTickets } from "../domain/ports/holder-tickets.reader.js";
import { ticketSnapshotOf } from "./ticket.mapper.js";

const ISSUE_ORDER = [{ issuedAt: "asc" }, { id: "asc" }] as const;

/** La langue relue : `en`, ou le français par défaut. */
function languageOf(raw: string): "fr" | "en" {
  return raw === "en" ? "en" : "fr";
}

/**
 * Les billets d'un détenteur, en une lecture par genre : l'inscription et ses
 * billets ; la commande, la langue de sa sélection et ses billets ; l'offre et
 * son billet. Le mur des sociétés n'est pas ici : un jeton signé désigne déjà
 * son détenteur, et l'équipe relit la société rendue.
 */
@Injectable()
export class PrismaHolderTicketsReader extends HolderTicketsReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  of(holder: TicketHolder): Promise<HolderTickets | null> {
    const readers = {
      registration: () => this.ofRegistration(holder),
      purchase: () => this.ofPurchase(holder),
      offer: () => this.ofOffer(holder),
    } as const;
    return readers[holder.kind]();
  }

  private async ofRegistration(holder: TicketHolder): Promise<HolderTickets | null> {
    const row = await this.prisma.folieEventRegistration.findUnique({
      where: { id: holder.id },
      include: { tickets: { orderBy: [...ISSUE_ORDER] } },
    });
    return row === null
      ? null
      : {
          holder,
          legalEntityId: row.legalEntityId,
          eventId: row.eventId,
          holderName: row.name,
          email: row.email,
          language: languageOf(row.language),
          tickets: row.tickets.map(ticketSnapshotOf),
        };
  }

  private async ofPurchase(holder: TicketHolder): Promise<HolderTickets | null> {
    const row = await this.prisma.folieEventPurchase.findUnique({
      where: { id: holder.id },
      include: {
        selection: { select: { language: true } },
        tickets: { orderBy: [...ISSUE_ORDER] },
      },
    });
    return row === null
      ? null
      : {
          holder,
          legalEntityId: row.legalEntityId,
          eventId: row.eventId,
          holderName: row.name,
          email: row.email,
          language: languageOf(row.selection.language),
          tickets: row.tickets.map(ticketSnapshotOf),
        };
  }

  /** Le billet offert, puis ses réémissions à chaque report : le dernier est le bon. */
  private async ofOffer(holder: TicketHolder): Promise<HolderTickets | null> {
    const row = await this.prisma.folieEventTicketOffer.findUnique({
      where: { id: holder.id },
      include: { ticket: true, reissuedTickets: { orderBy: [...ISSUE_ORDER] } },
    });
    if (row?.ticket == null) {
      return null;
    }
    return {
      holder,
      legalEntityId: row.legalEntityId,
      eventId: row.eventId,
      holderName: row.ticket.holderName,
      email: row.ticket.holderEmail,
      language: languageOf(row.language),
      tickets: [row.ticket, ...row.reissuedTickets].map(ticketSnapshotOf),
    };
  }
}
