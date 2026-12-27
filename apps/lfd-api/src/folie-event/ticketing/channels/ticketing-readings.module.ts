import { Module } from "@nestjs/common";

import { OfferLinkRepository } from "../invitations/domain/ports/offer-link.repository.js";
import { PrismaOfferLinkRepository } from "../invitations/infrastructure/prisma-offer-links.js";
import { EventMessageRepository } from "../messages/domain/ports/event-message.repository.js";
import { PrismaEventMessageRepository } from "../messages/infrastructure/prisma-event-message.repository.js";
import {
  PaidEventCancellations,
  TicketsOfCancelledEvent,
  TicketsOfRescheduledSession,
} from "../../programme/channels/index.js";
import { TicketingKeysModule } from "../keys/ticketing-keys.module.js";
import { TICKET_MAIL_PROVIDERS } from "../mails/mail-providers.js";
import { PaidEventCancellationDesk } from "../refunds/application/paid-event-cancellation.js";
import { UnpaidEventTickets } from "../refunds/application/unpaid-event-tickets.js";
import { CancellationPreviewReader } from "../refunds/domain/ports/cancellation-preview.reader.js";
import { EventCancellationRepository } from "../refunds/domain/ports/event-cancellation.repository.js";
import { PrismaCancellationPreviewReader } from "../refunds/infrastructure/prisma-cancellation-preview.reader.js";
import { PrismaEventCancellationRepository } from "../refunds/infrastructure/prisma-event-cancellation.repository.js";
import { RescheduledSessionTickets } from "../reschedule/application/rescheduled-session-tickets.js";
import { LiveHoldsReader } from "../reschedule/domain/ports/live-holds.reader.js";
import { SessionSeatMoves } from "../reschedule/domain/ports/session-seat-moves.js";
import { PrismaLiveHoldsReader } from "../reschedule/infrastructure/prisma-live-holds.reader.js";
import { PrismaSessionSeatMoves } from "../reschedule/infrastructure/prisma-session-seat-moves.js";
import { ResaleListingRepository } from "../resale/domain/ports/resale-listing.repository.js";
import {
  PrismaResaleListingReader,
  PrismaResaleListingRepository,
} from "../resale/infrastructure/prisma-resale-listings.js";
import { SeatStock } from "../seats/domain/ports/seat-stock.js";
import { PrismaSeatStock } from "../seats/infrastructure/prisma-seat-stock.js";
import { PrismaTakenSeats } from "../seats/infrastructure/prisma-taken-seats.js";
import { CancelledEventTickets } from "../tickets/application/cancelled-event-tickets.js";
import { TicketCodes } from "../tickets/domain/ports/ticket-codes.js";
import { TicketRepository } from "../tickets/domain/ports/ticket.repository.js";
import { RandomTicketCodes } from "../tickets/infrastructure/random-ticket-codes.js";
import { PrismaTicketRepository } from "../tickets/infrastructure/prisma-ticket.repository.js";
import { ResaleTicketsOnSale } from "./resale-tickets.js";
import { FreeResaleTickets } from "../resale/application/free-resale-tickets.js";
import { ResaleListingReader } from "../resale/domain/ports/resale-listing.reader.js";
import { PrismaSoldTickets } from "../tickets/infrastructure/prisma-sold-tickets.js";
import { SoldTickets } from "./sold-tickets.js";
import { TakenSeats } from "./taken-seats.js";

/**
 * Ce que la billetterie tient pour le programme, branché pour qui l'importe :
 * ses lectures (`TakenSeats`, `SoldTickets`, `ResaleTicketsOnSale`) et ce que le programme lui demande
 * (`TicketsOfCancelledEvent`, `plan-e2.md`, § 7 ; `PaidEventCancellations`,
 * `plan-e5.md`, § 6.4 ; `TicketsOfRescheduledSession`, § 6.3). Un module à part du module
 * de la billetterie : le programme l'importe, et la billetterie lit le
 * programme ; deux modules qui s'importeraient l'un l'autre ne se
 * construiraient pas.
 *
 * La jauge, les annonces de revente, les billets, leurs codes et leurs e-mails y sont branchés pour
 * l'annulation et le report seulement, sans être exportés : des adaptateurs sans état, que le module de
 * la billetterie branche aussi pour ses propres gestes. Le trousseau des clés, lui, a un état : il vient
 * de `TicketingKeysModule`, partagé, et ressort d'ici pour l'intercepteur des routes du programme qui signent.
 */
@Module({
  imports: [TicketingKeysModule],
  providers: [
    { provide: EventMessageRepository, useClass: PrismaEventMessageRepository },
    { provide: OfferLinkRepository, useClass: PrismaOfferLinkRepository },
    { provide: TakenSeats, useClass: PrismaTakenSeats },
    { provide: SoldTickets, useClass: PrismaSoldTickets },
    { provide: SeatStock, useClass: PrismaSeatStock },
    { provide: TicketRepository, useClass: PrismaTicketRepository },
    { provide: ResaleListingRepository, useClass: PrismaResaleListingRepository },
    { provide: ResaleListingReader, useClass: PrismaResaleListingReader },
    { provide: ResaleTicketsOnSale, useClass: FreeResaleTickets },
    CancelledEventTickets,
    { provide: TicketsOfCancelledEvent, useClass: UnpaidEventTickets },
    { provide: CancellationPreviewReader, useClass: PrismaCancellationPreviewReader },
    { provide: EventCancellationRepository, useClass: PrismaEventCancellationRepository },
    { provide: PaidEventCancellations, useClass: PaidEventCancellationDesk },
    { provide: TicketCodes, useClass: RandomTicketCodes },
    { provide: LiveHoldsReader, useClass: PrismaLiveHoldsReader },
    { provide: SessionSeatMoves, useClass: PrismaSessionSeatMoves },
    { provide: TicketsOfRescheduledSession, useClass: RescheduledSessionTickets },
    ...TICKET_MAIL_PROVIDERS,
  ],
  exports: [
    TicketingKeysModule,
    TakenSeats,
    SoldTickets,
    ResaleTicketsOnSale,
    TicketsOfCancelledEvent,
    PaidEventCancellations,
    TicketsOfRescheduledSession,
  ],
})
export class TicketingReadingsModule {}
