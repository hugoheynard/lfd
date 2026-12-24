import { DASHBOARD_CONTROLLERS, DASHBOARD_PROVIDERS } from "./dashboard/dashboard-providers.js";
import { Module } from "@nestjs/common";

import { AppConfig } from "../../platform/config/app-config.js";
import { ProgrammeReadingsModule } from "../programme/channels/programme-readings.module.js";
import { RecordDoorPassagesHandler } from "./door/application/record-door-passages.js";
import { DoorPassageLedger } from "./door/domain/ports/door-passage-ledger.js";
import { DoorPresenceReader } from "./door/domain/ports/door-presence.reader.js";
import { GetDoorCounterHandler } from "./door/application/get-door-counter.js";
import { DoorFlaggedPassagesReader } from "./door/domain/ports/door-flagged-passages.reader.js";
import { DoorTicketTallyReader } from "./door/domain/ports/door-ticket-tally.reader.js";
import { PrismaDoorFlaggedPassagesReader } from "./door/infrastructure/prisma-door-flagged-passages.reader.js";
import { PrismaDoorTicketTallyReader } from "./door/infrastructure/prisma-door-ticket-tally.reader.js";
import { PrismaDoorPassageLedger } from "./door/infrastructure/prisma-door-passage-ledger.js";
import { PrismaDoorPresenceReader } from "./door/infrastructure/prisma-door-presence.reader.js";
import { TicketEntries } from "./tickets/domain/ports/ticket-entries.js";
import { PrismaTicketEntries } from "./tickets/infrastructure/prisma-ticket-entries.js";
import { ListDoorChangesHandler } from "./door/application/list-door-changes.js";
import { ListDoorTablesHandler } from "./door/application/list-door-tables.js";
import { LoadDoorSessionHandler } from "./door/application/load-door-session.js";
import { SearchDoorTicketsHandler } from "./door/application/search-door-tickets.js";
import { IssueDoorAccessHandler } from "./door/application/issue-door-access.js";
import { ListDoorAccessesHandler } from "./door/application/list-door-accesses.js";
import { OpenDoorAccessHandler } from "./door/application/open-door-access.js";
import { ResolveDoorPassHandler } from "./door/application/resolve-door-pass.js";
import { RevokeDoorAccessHandler } from "./door/application/revoke-door-access.js";
import { DoorAccessReader } from "./door/domain/ports/door-access.reader.js";
import { DoorAccessRepository } from "./door/domain/ports/door-access.repository.js";
import { DoorChangesReader, DoorRosterReader } from "./door/domain/ports/door-roster.reader.js";
import { DoorSecrets } from "./door/domain/ports/door-secrets.js";
import { DoorTicketSearch } from "./door/domain/ports/door-ticket-search.js";
import { AdminDoorAccessesController } from "./door/http/admin-door-accesses.controller.js";
import { DoorAccessGuard } from "./door/http/door-access.guard.js";
import { PublicDoorController } from "./door/http/public-door.controller.js";
import { CryptoDoorSecrets } from "./door/infrastructure/crypto-door-secrets.js";
import { PrismaDoorAccessReader } from "./door/infrastructure/prisma-door-access.reader.js";
import { PrismaDoorAccessRepository } from "./door/infrastructure/prisma-door-access.repository.js";
import {
  PrismaDoorChangesReader,
  PrismaDoorRosterReader,
} from "./door/infrastructure/prisma-door-roster.js";
import { PrismaDoorTicketSearch } from "./door/infrastructure/prisma-door-ticket-search.js";
import { ExportEventGuestsHandler } from "./guests/application/export-event-guests.js";
import { MESSAGE_CONTROLLERS, MESSAGE_PROVIDERS } from "./messages/message-providers.js";
import {
  INVITATION_CONTROLLERS,
  INVITATION_PROVIDERS,
} from "./invitations/invitation-providers.js";
import { ListEventGuestsHandler } from "./guests/application/list-event-guests.js";
import { GuestListReader } from "./guests/domain/ports/guest-list.reader.js";
import { AdminEventGuestsController } from "./guests/http/admin-event-guests.controller.js";
import { PrismaGuestListReader } from "./guests/infrastructure/prisma-guest-list.reader.js";
import { TicketVerificationKeys } from "./keys/domain/ticket-verification-keys.js";
import { Ed25519VerificationKeys } from "./keys/infrastructure/ed25519-verification-keys.js";
import { GetOfferReportHandler } from "./offers/application/get-offer-report.js";
import { OfferTicketsHandler } from "./offers/application/offer-tickets.js";
import { SeatedOffer } from "./offers/application/seated-offer.js";
import { OfferedTickets } from "./offers/domain/ports/offered-tickets.js";
import { OfferReportReader } from "./offers/domain/ports/offer-report.reader.js";
import { TicketOfferRepository } from "./offers/domain/ports/ticket-offer.repository.js";
import { AdminOfferedTicketsController } from "./offers/http/admin-offered-tickets.controller.js";
import { PrismaOfferReportReader } from "./offers/infrastructure/prisma-offer-report.reader.js";
import { PrismaOfferedTickets } from "./offers/infrastructure/prisma-offered-tickets.js";
import { PrismaTicketOfferRepository } from "./offers/infrastructure/prisma-ticket-offer.repository.js";
import { RegisterHandler } from "./registration/application/register.js";
import { SeatedRegistration } from "./registration/application/seated-registration.js";
import { AddressTickets } from "./registration/domain/ports/address-tickets.js";
import { RegistrationRepository } from "./registration/domain/ports/registration.repository.js";
import { PublicRegistrationsController } from "./registration/http/public-registrations.controller.js";
import { PrismaAddressTickets } from "./registration/infrastructure/prisma-address-tickets.js";
import { PrismaRegistrationRepository } from "./registration/infrastructure/prisma-registration.repository.js";
import { RankedSeatStock } from "./seats/domain/ports/ranked-seat-stock.js";
import { SeatStock } from "./seats/domain/ports/seat-stock.js";
import {
  PrismaRankedSeatStock,
  PrismaSeatStock,
} from "./seats/infrastructure/prisma-seat-stock.js";
import { GetSelectionHandler } from "./selection/application/get-selection.js";
import { AcceptTermsHandler } from "./selection/application/accept-terms.js";
import { SalesTermsDesk } from "./terms/application/sales-terms-desk.js";
import { TermsOfUseDesk } from "./terms/application/terms-of-use-desk.js";
import { GiveBillingHandler } from "./selection/application/give-billing.js";
import { HoldSeatsHandler } from "./selection/application/hold-seats.js";
import { OpenSelectionHandler } from "./selection/application/open-selection.js";
import { ReleaseHoldHandler } from "./selection/application/release-hold.js";
import { SelectionExpiry } from "./selection/application/selection-expiry.js";
import { SweepExpiredSelectionsHandler } from "./selection/application/sweep-expired-selections.js";
import { AddressSeats } from "./selection/domain/ports/address-seats.js";
import { DueSelectionsReader } from "./selection/domain/ports/due-selections.reader.js";
import { SelectionOpenings } from "./selection/domain/ports/selection-openings.js";
import { SelectionReader } from "./selection/domain/ports/selection.reader.js";
import { SelectionRepository } from "./selection/domain/ports/selection.repository.js";
import { SelectionSecrets } from "./selection/domain/ports/selection-secrets.js";
import { PublicSelectionsController } from "./selection/http/public-selections.controller.js";
import { SelectionSweepController } from "./selection/http/selection-sweep.controller.js";
import { CryptoSelectionSecrets } from "./selection/infrastructure/crypto-selection-secrets.js";
import { PrismaAddressSeats } from "./selection/infrastructure/prisma-address-seats.js";
import { PrismaSelectionOpenings } from "./selection/infrastructure/prisma-selection-openings.js";
import {
  PrismaDueSelectionsReader,
  PrismaSelectionReader,
} from "./selection/infrastructure/prisma-selection.reader.js";
import { PrismaSelectionRepository } from "./selection/infrastructure/prisma-selection.repository.js";
import { FolieEventOrderSettlement } from "./purchase/application/folie-event-order-settlement.js";
import { FUNNEL_CONTROLLERS, FUNNEL_PROVIDERS } from "./funnel/funnel-providers.js";
import { MAIL_CONTROLLERS, MAIL_PROVIDERS, TICKET_MAIL_PROVIDERS } from "./mails/mail-providers.js";
import { PROMO_CONTROLLERS, PROMO_PROVIDERS } from "./promo/promo-providers.js";
import { PURCHASE_CONTROLLERS, PURCHASE_PROVIDERS } from "./purchase/purchase-providers.js";
import { REFUND_CONTROLLERS, REFUND_PROVIDERS } from "./refunds/refund-providers.js";
import { INVOICE_CONTROLLERS, INVOICE_PROVIDERS } from "./invoices/invoice-providers.js";
import {
  FISCAL_EXPORT_CONTROLLERS,
  FISCAL_EXPORT_PROVIDERS,
} from "./fiscal-export/fiscal-export-providers.js";
import { LEDGER_CONTROLLERS, LEDGER_PROVIDERS } from "./ledger/ledger-providers.js";
import {
  TICKET_TRANSFER_CONTROLLERS,
  TICKET_TRANSFER_PROVIDERS,
} from "./transfer/transfer-providers.js";
import { TICKET_RESALE_CONTROLLERS, TICKET_RESALE_PROVIDERS } from "./resale/resale-providers.js";
import { REPORT_CONTROLLERS, REPORT_PROVIDERS } from "./report/report-providers.js";
import { FolieEventSeatingApplication } from "./seating/application/folie-event-seating-application.js";
import { SEATING_CONTROLLERS, SEATING_PROVIDERS } from "./seating/seating-providers.js";
import {
  SALES_CURVE_CONTROLLERS,
  SALES_CURVE_PROVIDERS,
} from "./sales-curve/sales-curve-providers.js";
import { GuestDesk } from "./shared/application/guest-desk.js";
import { AttributeTicketHandler } from "./tickets/application/attribute-ticket.js";
import { CancelTicketByTeamHandler } from "./tickets/application/cancel-ticket-by-team.js";
import { ListMyTicketsHandler } from "./tickets/application/list-my-tickets.js";
import { ReturnTicketHandler } from "./tickets/application/return-ticket.js";
import { TicketCodes } from "./tickets/domain/ports/ticket-codes.js";
import { TicketRepository } from "./tickets/domain/ports/ticket.repository.js";
import { AdminTicketsController } from "./tickets/http/admin-tickets.controller.js";
import { PublicTicketsController } from "./tickets/http/public-tickets.controller.js";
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
 * L'équipe y offre des billets et en annule (`plan-e2.md`, § 5.5 et § 8.2),
 * derrière le droit des inscrits et le mur entre sociétés, que le programme
 * publie par sa porte.
 *
 * La sélection (`plan-e4.md`, § 5.2) y garde des places, gratuites ou
 * payantes, dans la même jauge, jusqu'à son échéance ; un balayage du cron de
 * cinq minutes rend celles des sélections échues. Payer fait naître la
 * commande (§ 5.3), le sujet `folie_event_order` que le module exporte pour
 * que `appBootstrap` le relie à `payment`. Un code promo (§ 5.6) s'y pose,
 * pris comme une place, et ouvre ses tarifs cachés. Le parcours d'achat
 * (§ 5.7) s'y compte, sans personne.
 *
 * La porte (`plan-e3.md`, § 7) y ouvre l'accès des téléphones de porte :
 * derrière le droit de la porte côté équipe, derrière un jeton d'appareil
 * côté téléphone.
 *
 * Les clés (lien d'accès, QR) se lisent dans `AppConfig` au démarrage ;
 * absentes, les adaptateurs refusent chaque usage et les routes publiques
 * répondent 503.
 */
@Module({
  imports: [ProgrammeReadingsModule],
  controllers: [
    PublicRegistrationsController,
    PublicTicketsController,
    AdminOfferedTicketsController,
    AdminTicketsController,
    AdminEventGuestsController,
    ...SALES_CURVE_CONTROLLERS,
    ...MESSAGE_CONTROLLERS,
    ...INVITATION_CONTROLLERS,
    AdminDoorAccessesController,
    PublicDoorController,
    PublicSelectionsController,
    SelectionSweepController,
    ...PURCHASE_CONTROLLERS,
    ...REFUND_CONTROLLERS,
    ...INVOICE_CONTROLLERS,
    ...REPORT_CONTROLLERS,
    ...DASHBOARD_CONTROLLERS,
    ...FISCAL_EXPORT_CONTROLLERS,
    ...LEDGER_CONTROLLERS,
    ...TICKET_TRANSFER_CONTROLLERS,
    ...TICKET_RESALE_CONTROLLERS,
    ...PROMO_CONTROLLERS,
    ...FUNNEL_CONTROLLERS,
    ...MAIL_CONTROLLERS,
    ...SEATING_CONTROLLERS,
  ],
  providers: [
    { provide: SeatStock, useClass: PrismaSeatStock },
    { provide: RankedSeatStock, useClass: PrismaRankedSeatStock },
    { provide: SelectionRepository, useClass: PrismaSelectionRepository },
    { provide: SelectionReader, useClass: PrismaSelectionReader },
    { provide: DueSelectionsReader, useClass: PrismaDueSelectionsReader },
    { provide: SelectionOpenings, useClass: PrismaSelectionOpenings },
    { provide: SelectionSecrets, useClass: CryptoSelectionSecrets },
    { provide: AddressSeats, useClass: PrismaAddressSeats },
    { provide: RegistrationRepository, useClass: PrismaRegistrationRepository },
    { provide: AddressTickets, useClass: PrismaAddressTickets },
    { provide: TicketRepository, useClass: PrismaTicketRepository },
    { provide: TicketCodes, useClass: RandomTicketCodes },
    { provide: OfferedTickets, useClass: PrismaOfferedTickets },
    { provide: TicketOfferRepository, useClass: PrismaTicketOfferRepository },
    { provide: OfferReportReader, useClass: PrismaOfferReportReader },
    { provide: GuestListReader, useClass: PrismaGuestListReader },
    { provide: DoorAccessRepository, useClass: PrismaDoorAccessRepository },
    { provide: DoorAccessReader, useClass: PrismaDoorAccessReader },
    { provide: DoorSecrets, useClass: CryptoDoorSecrets },
    { provide: DoorRosterReader, useClass: PrismaDoorRosterReader },
    { provide: DoorChangesReader, useClass: PrismaDoorChangesReader },
    { provide: DoorTicketSearch, useClass: PrismaDoorTicketSearch },
    { provide: DoorPassageLedger, useClass: PrismaDoorPassageLedger },
    { provide: DoorPresenceReader, useClass: PrismaDoorPresenceReader },
    { provide: DoorTicketTallyReader, useClass: PrismaDoorTicketTallyReader },
    { provide: DoorFlaggedPassagesReader, useClass: PrismaDoorFlaggedPassagesReader },
    { provide: TicketEntries, useClass: PrismaTicketEntries },
    {
      provide: TicketVerificationKeys,
      useFactory: (config: AppConfig) => new Ed25519VerificationKeys(config.folieEventTicketKeys()),
      inject: [AppConfig],
    },
    SeatedRegistration,
    RegisterHandler,
    ListMyTicketsHandler,
    ReturnTicketHandler,
    GuestDesk,
    SeatedOffer,
    OfferTicketsHandler,
    GetOfferReportHandler,
    AttributeTicketHandler,
    CancelTicketByTeamHandler,
    ListEventGuestsHandler,
    ExportEventGuestsHandler,
    ...SALES_CURVE_PROVIDERS,
    ...MESSAGE_PROVIDERS,
    ...INVITATION_PROVIDERS,
    IssueDoorAccessHandler,
    ListDoorAccessesHandler,
    RevokeDoorAccessHandler,
    OpenDoorAccessHandler,
    ResolveDoorPassHandler,
    DoorAccessGuard,
    LoadDoorSessionHandler,
    ListDoorChangesHandler,
    ListDoorTablesHandler,
    SearchDoorTicketsHandler,
    RecordDoorPassagesHandler,
    GetDoorCounterHandler,
    SelectionExpiry,
    OpenSelectionHandler,
    HoldSeatsHandler,
    ReleaseHoldHandler,
    GiveBillingHandler,
    AcceptTermsHandler,
    SalesTermsDesk,
    TermsOfUseDesk,
    GetSelectionHandler,
    SweepExpiredSelectionsHandler,
    ...PURCHASE_PROVIDERS,
    ...REFUND_PROVIDERS,
    ...INVOICE_PROVIDERS,
    ...REPORT_PROVIDERS,
    ...DASHBOARD_PROVIDERS,
    ...FISCAL_EXPORT_PROVIDERS,
    ...LEDGER_PROVIDERS,
    ...PROMO_PROVIDERS,
    ...FUNNEL_PROVIDERS,
    ...TICKET_TRANSFER_PROVIDERS,
    ...TICKET_RESALE_PROVIDERS,
    ...TICKET_MAIL_PROVIDERS,
    ...MAIL_PROVIDERS,
    ...SEATING_PROVIDERS,
  ],
  exports: [FolieEventOrderSettlement, FolieEventSeatingApplication],
})
export class FolieEventTicketingModule {}
