import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import {
  EventReportReader,
  type EventReportFigures,
  type MoneyFigures,
  type PresenceFigures,
  type RateFigures,
  type ResaleFigures,
  type TicketTally,
} from "../domain/ports/event-report.reader.js";
import {
  moneyOf,
  presenceOf,
  ratesOf,
  refundedTicketsOf,
  resalesOf,
  ticketsOf,
} from "./event-report.sql.js";

/** Une origine de billet, telle que la requête la range. */
type TicketKind = "sold" | "offered" | "free";

interface TallyRow extends TicketTally {
  readonly kind: TicketKind;
  readonly reissued: number;
}

const NO_TICKET: TicketTally = { issued: 0, standing: 0, used: 0, cancelled: 0, valueCents: 0 };

/**
 * Le bilan en six requêtes de comptage, toutes sur `folie_event`, la société
 * dans chaque `where` : rien ne se charge pour être compté en mémoire.
 */
@Injectable()
export class PrismaEventReportReader extends EventReportReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async of(eventId: string, legalEntityId: string): Promise<EventReportFigures> {
    const tallies = await this.prisma.$queryRaw<readonly TallyRow[]>(
      ticketsOf(eventId, legalEntityId),
    );
    const [refunded] = await this.prisma.$queryRaw<readonly { readonly count: number }[]>(
      refundedTicketsOf(eventId, legalEntityId),
    );
    const [resales] = await this.prisma.$queryRaw<readonly ResaleFigures[]>(
      resalesOf(eventId, legalEntityId),
    );
    const [presence] = await this.prisma.$queryRaw<readonly PresenceFigures[]>(
      presenceOf(eventId, legalEntityId),
    );
    const rates = await this.prisma.$queryRaw<readonly RateFigures[]>(
      ratesOf(eventId, legalEntityId),
    );
    const [money] = await this.prisma.$queryRaw<readonly MoneyFigures[]>(
      moneyOf(eventId, legalEntityId),
    );
    return {
      sold: tallyOf(tallies, "sold"),
      offered: tallyOf(tallies, "offered"),
      free: tallyOf(tallies, "free"),
      reissued: tallies.reduce((sum, row) => sum + row.reissued, 0),
      refundedTickets: refunded?.count ?? 0,
      resales: resales ?? { count: 0, soldCents: 0, dueCents: 0 },
      presence: presence ?? { ticketEntries: 0, walkIns: 0, exits: 0 },
      rates,
      money: money ?? EMPTY_MONEY,
    };
  }
}

const EMPTY_MONEY: MoneyFigures = {
  paidPurchases: 0,
  collectedCents: 0,
  unticketedCents: 0,
  refundDecidedCents: 0,
  refundedCents: 0,
  toRefundCents: 0,
  refundedByHandPurchases: 0,
  refundedByHandCollectedCents: 0,
};

function tallyOf(rows: readonly TallyRow[], kind: TicketKind): TicketTally {
  const row = rows.find((one) => one.kind === kind);
  if (row === undefined) {
    return NO_TICKET;
  }
  const { issued, standing, used, cancelled, valueCents } = row;
  return { issued, standing, used, cancelled, valueCents };
}
