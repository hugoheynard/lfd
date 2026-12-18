import { Module } from "@nestjs/common";

import { AppConfig } from "../../platform/config/app-config.js";
import { ProgrammeReadingsModule } from "../programme/channels/programme-readings.module.js";
import { AccessTokens } from "./keys/domain/access-tokens.js";
import { TicketSigner } from "./keys/domain/ticket-signer.js";
import { Ed25519TicketSigner } from "./keys/infrastructure/ed25519-ticket-signer.js";
import { HmacAccessTokens } from "./keys/infrastructure/hmac-access-tokens.js";
import { RegisterHandler } from "./registration/application/register.js";
import { SeatedRegistration } from "./registration/application/seated-registration.js";
import { AddressTickets } from "./registration/domain/ports/address-tickets.js";
import { RegistrationRepository } from "./registration/domain/ports/registration.repository.js";
import { PublicRegistrationsController } from "./registration/http/public-registrations.controller.js";
import { PrismaAddressTickets } from "./registration/infrastructure/prisma-address-tickets.js";
import { PrismaRegistrationRepository } from "./registration/infrastructure/prisma-registration.repository.js";
import { SeatStock } from "./seats/domain/ports/seat-stock.js";
import { PrismaSeatStock } from "./seats/infrastructure/prisma-seat-stock.js";
import { ListMyTicketsHandler } from "./tickets/application/list-my-tickets.js";
import { ReturnTicketHandler } from "./tickets/application/return-ticket.js";
import { RegistrationTicketsReader } from "./tickets/domain/ports/registration-tickets.reader.js";
import { TicketCodes } from "./tickets/domain/ports/ticket-codes.js";
import { TicketRepository } from "./tickets/domain/ports/ticket.repository.js";
import { PublicTicketsController } from "./tickets/http/public-tickets.controller.js";
import { PrismaRegistrationTicketsReader } from "./tickets/infrastructure/prisma-registration-tickets.reader.js";
import { PrismaTicketRepository } from "./tickets/infrastructure/prisma-ticket.repository.js";
import { RandomTicketCodes } from "./tickets/infrastructure/random-ticket-codes.js";

/**
 * **La billetterie** — ce qui a été donné : la jauge des places prises, les
 * inscriptions et leurs billets (`documentation/folie-event/plan-e2.md`, § 5).
 * Le programme dit ce qui se vend ; la billetterie le lit par ses lectures
 * publiées (`OpenSessions`, `PublishedEvents`) et ne lit aucune de ses tables,
 * et le programme aucune des siennes. Ses lectures pour le programme sont dans
 * `channels/`.
 *
 * Les clés (lien d'accès, QR) se lisent dans `AppConfig` au démarrage ;
 * absentes, les adaptateurs refusent chaque usage et les routes publiques
 * répondent 503.
 */
@Module({
  imports: [ProgrammeReadingsModule],
  controllers: [PublicRegistrationsController, PublicTicketsController],
  providers: [
    { provide: SeatStock, useClass: PrismaSeatStock },
    { provide: RegistrationRepository, useClass: PrismaRegistrationRepository },
    { provide: AddressTickets, useClass: PrismaAddressTickets },
    { provide: TicketRepository, useClass: PrismaTicketRepository },
    { provide: RegistrationTicketsReader, useClass: PrismaRegistrationTicketsReader },
    { provide: TicketCodes, useClass: RandomTicketCodes },
    {
      provide: AccessTokens,
      useFactory: (config: AppConfig) => new HmacAccessTokens(config.folieEventAccessKey()),
      inject: [AppConfig],
    },
    {
      provide: TicketSigner,
      useFactory: (config: AppConfig) => new Ed25519TicketSigner(config.folieEventTicketKeys()),
      inject: [AppConfig],
    },
    SeatedRegistration,
    RegisterHandler,
    ListMyTicketsHandler,
    ReturnTicketHandler,
  ],
})
export class FolieEventTicketingModule {}
