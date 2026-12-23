import type { Provider, Type } from "@nestjs/common";

import { AppConfig } from "../../../platform/config/app-config.js";
import { GuestLinkTokens } from "../keys/domain/guest-link-tokens.js";
import { HmacGuestLinkTokens } from "../keys/infrastructure/hmac-guest-link-tokens.js";
import { AnswerAllergiesHandler } from "./application/answer-allergies.js";
import { BuyerTickets } from "./application/buyer-tickets.js";
import { BuyerVisits } from "./application/buyer-visits.js";
import { CelebrateBookingHandler } from "./application/celebrate-booking.js";
import { CreatePartyCodeHandler } from "./application/create-party-code.js";
import { EraseBookingCelebrationHandler } from "./application/erase-booking-celebration.js";
import { EraseMyAllergiesHandler } from "./application/erase-my-allergies.js";
import { FolieEventSeatingApplication } from "./application/folie-event-seating-application.js";
import { GetGuestPageHandler } from "./application/get-guest-page.js";
import { GetMyTableHandler } from "./application/get-my-table.js";
import { GuestLinks } from "./application/guest-links.js";
import { JoinPartyHandler } from "./application/join-party.js";
import { NameGuestHandler } from "./application/name-guest.js";
import { NameMyselfHandler } from "./application/name-myself.js";
import { OnlineChanges } from "./application/online-changes.js";
import { RenewGuestLinkHandler } from "./application/renew-guest-link.js";
import { SeatableTickets } from "./domain/ports/seatable-tickets.js";
import { TicketReplacements } from "./domain/ports/ticket-replacements.js";
import { PublicClientGuard } from "./http/public-client.guard.js";
import { PublicGuestController } from "./http/public-guest.controller.js";
import { PublicTableController } from "./http/public-table.controller.js";
import { PrismaSeatableTickets } from "./infrastructure/prisma-seatable-tickets.js";
import { PrismaTicketReplacements } from "./infrastructure/prisma-ticket-replacements.js";

export const SEATING_CONTROLLERS: readonly Type[] = [PublicTableController, PublicGuestController];

/**
 * Ce que la billetterie répond au plan de table, et ce qu'elle en ouvre à ses
 * clients (`plan-de-table.md`, § 9) : elle les reconnaît, puis passe par
 * `seating/channels/guests/`, que la racine relie.
 */
export const SEATING_PROVIDERS: readonly Provider[] = [
  { provide: SeatableTickets, useClass: PrismaSeatableTickets },
  { provide: TicketReplacements, useClass: PrismaTicketReplacements },
  {
    provide: GuestLinkTokens,
    useFactory: (config: AppConfig) => new HmacGuestLinkTokens(config.folieEventAccessKey()),
    inject: [AppConfig],
  },
  FolieEventSeatingApplication,
  PublicClientGuard,
  BuyerVisits,
  BuyerTickets,
  GuestLinks,
  OnlineChanges,
  GetMyTableHandler,
  CreatePartyCodeHandler,
  JoinPartyHandler,
  CelebrateBookingHandler,
  EraseBookingCelebrationHandler,
  NameGuestHandler,
  RenewGuestLinkHandler,
  GetGuestPageHandler,
  NameMyselfHandler,
  AnswerAllergiesHandler,
  EraseMyAllergiesHandler,
];
