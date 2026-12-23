import type { Provider, Type } from "@nestjs/common";

import { TakenSeats } from "../channels/taken-seats.js";
import { SeatStockLocks } from "../seats/domain/ports/seat-stock-locks.js";
import { PrismaSeatStockLocks } from "../seats/infrastructure/prisma-seat-stock-locks.js";
import { PrismaTakenSeats } from "../seats/infrastructure/prisma-taken-seats.js";
import { CloseEndedListingsHandler } from "./application/close-ended-listings.js";
import { HoldResaleTicketsHandler } from "./application/hold-resale-tickets.js";
import { ListEventResalesHandler } from "./application/list-event-resales.js";
import { ListTicketHandler } from "./application/list-ticket.js";
import { LiveListings } from "./application/live-listings.js";
import { RefundSoldListing } from "./application/refund-sold-listing.js";
import { ResaleRefunds } from "./application/resale-refunds.js";
import { ResaleSoldFacts } from "./application/resale-sold-fact.js";
import { ResoldTickets } from "./application/resold-tickets.js";
import { RetryResaleRefundHandler } from "./application/retry-resale-refund.js";
import { TicketResaleViews } from "./application/ticket-resale-views.js";
import { WithdrawListingHandler } from "./application/withdraw-listing.js";
import { EventResalesReader } from "./domain/ports/event-resales.reader.js";
import { ResaleListingReader } from "./domain/ports/resale-listing.reader.js";
import { ResaleListingRepository } from "./domain/ports/resale-listing.repository.js";
import { AdminEventResalesController } from "./http/admin-event-resales.controller.js";
import { AdminResaleRefundsController } from "./http/admin-resale-refunds.controller.js";
import { PublicResaleController } from "./http/public-resale.controller.js";
import { PrismaEventResalesReader } from "./infrastructure/prisma-event-resales.reader.js";
import {
  PrismaResaleListingReader,
  PrismaResaleListingRepository,
} from "./infrastructure/prisma-resale-listings.js";

/** **La revente d'un billet** (`plan-e6.md`, § 6) : mettre en vente, retirer, fermer à l'heure, acheter, rembourser le vendeur. */
export const TICKET_RESALE_CONTROLLERS: readonly Type[] = [
  PublicResaleController,
  AdminResaleRefundsController,
  AdminEventResalesController,
];

export const TICKET_RESALE_PROVIDERS: readonly Provider[] = [
  { provide: ResaleListingRepository, useClass: PrismaResaleListingRepository },
  { provide: ResaleListingReader, useClass: PrismaResaleListingReader },
  { provide: SeatStockLocks, useClass: PrismaSeatStockLocks },
  { provide: TakenSeats, useClass: PrismaTakenSeats },
  LiveListings,
  TicketResaleViews,
  ListTicketHandler,
  WithdrawListingHandler,
  CloseEndedListingsHandler,
  HoldResaleTicketsHandler,
  ResoldTickets,
  ResaleSoldFacts,
  ResaleRefunds,
  RefundSoldListing,
  RetryResaleRefundHandler,
  { provide: EventResalesReader, useClass: PrismaEventResalesReader },
  ListEventResalesHandler,
];
