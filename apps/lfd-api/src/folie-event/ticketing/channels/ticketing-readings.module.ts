import { Module } from "@nestjs/common";

import { PaidEventCancellations, TicketsOfCancelledEvent } from "../../programme/channels/index.js";
import { TICKET_MAIL_PROVIDERS } from "../mails/mail-providers.js";
import { PaidEventCancellationDesk } from "../refunds/application/paid-event-cancellation.js";
import { CancellationPreviewReader } from "../refunds/domain/ports/cancellation-preview.reader.js";
import { EventCancellationRepository } from "../refunds/domain/ports/event-cancellation.repository.js";
import { PrismaCancellationPreviewReader } from "../refunds/infrastructure/prisma-cancellation-preview.reader.js";
import { PrismaEventCancellationRepository } from "../refunds/infrastructure/prisma-event-cancellation.repository.js";
import { SeatStock } from "../seats/domain/ports/seat-stock.js";
import { PrismaSeatStock } from "../seats/infrastructure/prisma-seat-stock.js";
import { PrismaTakenSeats } from "../seats/infrastructure/prisma-taken-seats.js";
import { CancelledEventTickets } from "../tickets/application/cancelled-event-tickets.js";
import { TicketRepository } from "../tickets/domain/ports/ticket.repository.js";
import { PrismaTicketRepository } from "../tickets/infrastructure/prisma-ticket.repository.js";
import { TakenSeats } from "./taken-seats.js";

/**
 * Ce que la billetterie tient pour le programme, branché pour qui l'importe :
 * ses lectures (`TakenSeats`) et ce que le programme lui demande
 * (`TicketsOfCancelledEvent`, `plan-e2.md`, § 7 ; `PaidEventCancellations`,
 * `plan-e5.md`, § 6.4). Un module à part du module
 * de la billetterie : le programme l'importe, et la billetterie lit le
 * programme ; deux modules qui s'importeraient l'un l'autre ne se
 * construiraient pas.
 *
 * La jauge, les billets et leurs e-mails y sont branchés pour l'annulation
 * seulement, sans être exportés : des adaptateurs sans état, que le module de
 * la billetterie branche aussi pour ses propres gestes.
 */
@Module({
  providers: [
    { provide: TakenSeats, useClass: PrismaTakenSeats },
    { provide: SeatStock, useClass: PrismaSeatStock },
    { provide: TicketRepository, useClass: PrismaTicketRepository },
    CancelledEventTickets,
    { provide: TicketsOfCancelledEvent, useExisting: CancelledEventTickets },
    { provide: CancellationPreviewReader, useClass: PrismaCancellationPreviewReader },
    { provide: EventCancellationRepository, useClass: PrismaEventCancellationRepository },
    { provide: PaidEventCancellations, useClass: PaidEventCancellationDesk },
    ...TICKET_MAIL_PROVIDERS,
  ],
  exports: [TakenSeats, TicketsOfCancelledEvent, PaidEventCancellations],
})
export class TicketingReadingsModule {}
