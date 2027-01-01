import { Module } from "@nestjs/common";

import { GetCompanyAccessHandler } from "./access/application/get-company-access.js";
import { GrantCompanyAccessHandler } from "./access/application/grant-company-access.js";
import { ListMyCompaniesHandler } from "./access/application/list-my-companies.js";
import { RevokeCompanyAccessHandler } from "./access/application/revoke-company-access.js";
import { CompanyAccessReader } from "./access/domain/ports/company-access.reader.js";
import { CompanyAccessRepository } from "./access/domain/ports/company-access.repository.js";
import { CompanyScopes } from "./access/domain/ports/company-scopes.js";
import { AdminManagedCompaniesController } from "./access/http/admin-managed-companies.controller.js";
import { AdminCompanyAccessController } from "./access/http/admin-company-access.controller.js";
import { PrismaCompanyAccessReader } from "./access/infrastructure/prisma-company-access.reader.js";
import { PrismaCompanyAccessRepository } from "./access/infrastructure/prisma-company-access.repository.js";
import { PrismaCompanyScopes } from "./access/infrastructure/prisma-company-scopes.js";
import { PosterCarriers } from "./posters/domain/poster-carriers.js";
import { PrismaPosterCarriers } from "./posters/infrastructure/prisma-poster-carriers.js";
import { PosterMediaCarriers } from "./posters/media/poster-media-carriers.js";
import { ProgrammeDesk } from "./shared/application/programme-desk.js";
import { ArchiveThemeHandler } from "./theme/application/archive-theme.js";
import { CorrectThemeHandler } from "./theme/application/correct-theme.js";
import { DeclareThemeHandler } from "./theme/application/declare-theme.js";
import { DuplicateThemeHandler } from "./theme/application/duplicate-theme.js";
import { GetThemeHandler } from "./theme/application/get-theme.js";
import { ListThemesHandler } from "./theme/application/list-themes.js";
import { RestoreThemeHandler } from "./theme/application/restore-theme.js";
import { ThemeReader } from "./theme/domain/ports/theme.reader.js";
import { PrismaThemeReader } from "./theme/infrastructure/prisma-theme.reader.js";
import { ThemeRepository } from "./theme/domain/ports/theme.repository.js";
import { PrismaThemeRepository } from "./theme/infrastructure/prisma-theme.repository.js";
import { AdminEventThemesController } from "./theme/http/admin-event-themes.controller.js";
import { ChooseSpacesHandler } from "./spaces/application/choose-spaces.js";
import { CopiedSpaces } from "./spaces/application/copied-spaces.js";
import { EventAttendances } from "./spaces/application/event-attendances.js";
import { GetSpaceChoiceHandler } from "./spaces/application/get-space-choice.js";
import { SpaceChoiceRepository } from "./spaces/domain/ports/space-choice.repository.js";
import { SpaceHolders } from "./spaces/domain/ports/space-holders.js";
import { AdminSpaceChoicesController } from "./spaces/http/admin-space-choices.controller.js";
import { PrismaSpaceChoiceRepository } from "./spaces/infrastructure/prisma-space-choice.repository.js";
import { PrismaSpaceHolders } from "./spaces/infrastructure/prisma-space-holders.js";
import { GetLegalVersionHandler } from "./legal/application/get-legal-version.js";
import { LegalDesk } from "./legal/application/legal-desk.js";
import { ListLegalTextsHandler } from "./legal/application/list-legal-texts.js";
import { PublishLegalTextHandler } from "./legal/application/publish-legal-text.js";
import { WriteLegalTextHandler } from "./legal/application/write-legal-text.js";
import { CompaniesOfSite } from "./legal/domain/ports/companies-of-site.js";
import { AdminLegalTextsController } from "./legal/http/admin-legal-texts.controller.js";
import { PublicLegalTextsController } from "./legal/http/public-legal-texts.controller.js";
import { PrismaCompaniesOfSite } from "./legal/infrastructure/prisma-companies-of-site.js";
import { VenueAttendances } from "./venue/application/venue-attendances.js";
import { ArchiveVenueHandler } from "./venue/application/archive-venue.js";
import { CorrectVenueHandler } from "./venue/application/correct-venue.js";
import { DeclareVenueHandler } from "./venue/application/declare-venue.js";
import { GetVenueHandler } from "./venue/application/get-venue.js";
import { ListVenuesHandler } from "./venue/application/list-venues.js";
import { RestoreVenueHandler } from "./venue/application/restore-venue.js";
import { VenueReader } from "./venue/domain/ports/venue.reader.js";
import { PrismaVenueReader } from "./venue/infrastructure/prisma-venue.reader.js";
import { VenueRepository } from "./venue/domain/ports/venue.repository.js";
import { PrismaVenueRepository } from "./venue/infrastructure/prisma-venue.repository.js";
import { AdminEventVenuesController } from "./venue/http/admin-event-venues.controller.js";
import { AdminTicketedEventsController } from "./event/http/admin-ticketed-events.controller.js";
import { AdminEventLifecycleController } from "./event/http/admin-event-lifecycle.controller.js";
import { AdminPaidCancellationController } from "./event/http/admin-paid-cancellation.controller.js";
import { AdminSessionRescheduleController } from "./event/http/admin-session-reschedule.controller.js";
import { ArchiveEventHandler } from "./event/application/archive-event.js";
import { CancelEventHandler } from "./event/application/cancel-event.js";
import { CancelPaidEventHandler } from "./event/application/cancel-paid-event.js";
import { RescheduleSessionHandler } from "./event/application/reschedule-session.js";
import { PauseEventHandler } from "./event/application/pause-event.js";
import { PublicationChecks } from "./event/application/publication-checks.js";
import { PublishEventsHandler } from "./event/application/publish-events.js";
import { RestoreEventHandler } from "./event/application/restore-event.js";
import { ResumeEventHandler } from "./event/application/resume-event.js";
import { WithdrawEventHandler } from "./event/application/withdraw-event.js";
import { AddDayHandler } from "./recurring/application/add-day.js";
import { ChangeRecurringEventHandler } from "./recurring/application/change-recurring-event.js";
import { PreviewRecurringChangeHandler } from "./recurring/application/preview-recurring-change.js";
import { RecurringChange } from "./recurring/application/recurring-change.js";
import { RecurringChoiceReader } from "./recurring/application/recurring-choices.js";
import { ChooseDayThemeHandler } from "./recurring/application/choose-day-theme.js";
import { DeclareRecurringEventHandler } from "./recurring/application/declare-recurring-event.js";
import { GetRecurringCalendarHandler } from "./recurring/application/get-recurring-calendar.js";
import { GetRecurringEventHandler } from "./recurring/application/get-recurring-event.js";
import { ListRecurringEventsHandler } from "./recurring/application/list-recurring-events.js";
import { PrepareDatesHandler } from "./recurring/application/prepare-dates.js";
import { RecurringDesk } from "./recurring/application/recurring-support.js";
import { ResumeDayHandler } from "./recurring/application/resume-day.js";
import { SkipDayHandler } from "./recurring/application/skip-day.js";
import { RecurringEventReader } from "./recurring/domain/ports/recurring-event.reader.js";
import { RecurringEventRepository } from "./recurring/domain/ports/recurring-event.repository.js";
import { AdminRecurringEventsController } from "./recurring/http/admin-recurring-events.controller.js";
import { PrismaRecurringEventReader } from "./recurring/infrastructure/prisma-recurring-event.reader.js";
import { PrismaRecurringEventRepository } from "./recurring/infrastructure/prisma-recurring-event.repository.js";
import { RecurringDates } from "./event/domain/ports/recurring-dates.js";
import { PrismaRecurringDates } from "./event/infrastructure/prisma-recurring-dates.js";
import { EventChoiceReader } from "./event/application/event-choices.js";
import { EventRegistry } from "./event/application/event-registry.js";
import { CorrectEventDetailsHandler } from "./event/application/correct-event-details.js";
import { DraftEventHandler } from "./event/application/draft-event.js";
import { DuplicateEventHandler } from "./event/application/duplicate-event.js";
import { GetEventHandler } from "./event/application/get-event.js";
import { GetCompanyCardAccountsHandler } from "./access/application/get-company-card-accounts.js";
import { GetEventCardAccountsHandler } from "./event/application/get-event-card-accounts.js";
import { GetPublicationGapsHandler } from "./event/application/get-publication-gaps.js";
import { GetEventSeatsHandler } from "./event/application/get-event-seats.js";
import { ListEventsHandler } from "./event/application/list-events.js";
import { SearchEventsHandler } from "./event/application/search-events.js";
import { SetEventSessionsHandler } from "./event/application/set-event-sessions.js";
import { SetOfferQuotaHandler } from "./event/application/set-offer-quota.js";
import { SetBuyerRefundHoursHandler } from "./event/application/set-buyer-refund-hours.js";
import { SetResaleSettingsHandler } from "./event/application/set-resale-settings.js";
import { SetTransferRulesHandler } from "./event/application/set-transfer-rules.js";
import { SetPartnerLogosHandler } from "./event/application/set-partner-logos.js";
import { SetEventFeaturedHandler } from "./event/application/set-event-featured.js";
import { SetEventSoldOutHandler } from "./event/application/set-event-sold-out.js";
import { SetEventSibilHandler } from "./event/application/set-event-sibil.js";
import { SetEventTicketTypesHandler } from "./event/application/set-event-ticket-types.js";
import { SetEventPaymentHandler } from "./event/application/set-event-payment.js";
import { SetTicketTypePriceStepsHandler } from "./event/application/set-ticket-type-price-steps.js";
import { GetPriceHistoryHandler } from "./event/application/get-price-history.js";
import { SimulateRevenueHandler } from "./event/application/simulate-revenue.js";
import { AdminEventDeclarationsController } from "./event/http/admin-event-declarations.controller.js";
import { AdminEventSalesController } from "./event/http/admin-event-sales.controller.js";
import { EventSearch } from "./event/domain/ports/event-search.js";
import { EventReader } from "./event/domain/ports/event.reader.js";
import { PrismaEventSearch } from "./event/infrastructure/prisma-event-search.js";
import { PrismaEventReader } from "./event/infrastructure/prisma-event.reader.js";
import { EventRepository } from "./event/domain/ports/event.repository.js";
import { PrismaEventRepository } from "./event/infrastructure/prisma-event.repository.js";
import { EventNumbers } from "./event/domain/ports/event-numbers.js";
import { PrismaEventNumbers } from "./event/infrastructure/prisma-event-numbers.js";
import { EventSlugs } from "./event/domain/ports/event-slugs.js";
import { PrismaEventSlugs } from "./event/infrastructure/prisma-event-slugs.js";
import { TicketingReadingsModule } from "../ticketing/channels/ticketing-readings.module.js";
import { ProgrammeReadingsModule } from "./channels/programme-readings.module.js";
import { GetPublicAvailabilityHandler } from "./public/application/get-public-availability.js";
import { GetPublicEventHandler } from "./public/application/get-public-event.js";
import { ListPublicSalesHandler } from "./public/application/list-public-sales.js";
import { ListPublicAddressesHandler } from "./public/application/list-public-addresses.js";
import { ListPublicEventsHandler } from "./public/application/list-public-events.js";
import { PublicEventSalesController } from "./public/http/public-event-sales.controller.js";
import { PublicEventAddressesController } from "./public/http/public-event-addresses.controller.js";
import { PublicEventsController } from "./public/http/public-events.controller.js";

/**
 * **Le programme** — ce qui se prépare avant de vendre : lieux, thèmes,
 * événements, rendez-vous (`documentation/folie-event/plan-e1.md`, § 5), et le
 * mur entre sociétés qu'ils portent tous (§ 6).
 *
 * Les noms des sociétés et de l'équipe viennent des lectures publiées par
 * `legal-entities` et `staff`, dont les modules sont globaux ; les places
 * prises, de celles de la billetterie.
 */
@Module({
  imports: [TicketingReadingsModule, ProgrammeReadingsModule],
  controllers: [
    AdminLegalTextsController,
    PublicLegalTextsController,
    PublicEventsController,
    PublicEventAddressesController,
    PublicEventSalesController,
    AdminCompanyAccessController,
    AdminManagedCompaniesController,
    AdminEventVenuesController,
    AdminEventThemesController,
    AdminTicketedEventsController,
    AdminEventSalesController,
    AdminEventDeclarationsController,
    AdminEventLifecycleController,
    AdminPaidCancellationController,
    AdminSessionRescheduleController,
    AdminRecurringEventsController,
    AdminSpaceChoicesController,
  ],
  providers: [
    LegalDesk,
    ListLegalTextsHandler,
    WriteLegalTextHandler,
    PublishLegalTextHandler,
    GetLegalVersionHandler,
    { provide: CompaniesOfSite, useClass: PrismaCompaniesOfSite },
    { provide: CompanyAccessRepository, useClass: PrismaCompanyAccessRepository },
    { provide: CompanyAccessReader, useClass: PrismaCompanyAccessReader },
    { provide: CompanyScopes, useClass: PrismaCompanyScopes },
    GrantCompanyAccessHandler,
    RevokeCompanyAccessHandler,
    GetCompanyAccessHandler,
    ListMyCompaniesHandler,
    ProgrammeDesk,
    { provide: PosterCarriers, useClass: PrismaPosterCarriers },
    PosterMediaCarriers,
    EventChoiceReader,
    EventRegistry,
    RecurringDesk,
    RecurringChoiceReader,
    RecurringChange,
    ChangeRecurringEventHandler,
    PreviewRecurringChangeHandler,
    DeclareRecurringEventHandler,
    PrepareDatesHandler,
    SkipDayHandler,
    ResumeDayHandler,
    AddDayHandler,
    ChooseDayThemeHandler,
    ListRecurringEventsHandler,
    GetRecurringEventHandler,
    GetRecurringCalendarHandler,
    { provide: RecurringEventRepository, useClass: PrismaRecurringEventRepository },
    { provide: RecurringEventReader, useClass: PrismaRecurringEventReader },
    { provide: RecurringDates, useClass: PrismaRecurringDates },
    PublicationChecks,
    PublishEventsHandler,
    WithdrawEventHandler,
    PauseEventHandler,
    ResumeEventHandler,
    CancelEventHandler,
    CancelPaidEventHandler,
    RescheduleSessionHandler,
    ArchiveEventHandler,
    RestoreEventHandler,
    CorrectEventDetailsHandler,
    DraftEventHandler,
    DuplicateEventHandler,
    GetEventHandler,
    GetEventCardAccountsHandler,
    GetCompanyCardAccountsHandler,
    GetPublicationGapsHandler,
    GetEventSeatsHandler,
    ListEventsHandler,
    SearchEventsHandler,
    SetEventSessionsHandler,
    SetEventTicketTypesHandler,
    SetEventPaymentHandler,
    SetTicketTypePriceStepsHandler,
    SimulateRevenueHandler,
    GetPriceHistoryHandler,
    SetOfferQuotaHandler,
    SetBuyerRefundHoursHandler,
    SetTransferRulesHandler,
    SetResaleSettingsHandler,
    SetEventSibilHandler,
    SetEventFeaturedHandler,
    SetEventSoldOutHandler,
    SetPartnerLogosHandler,
    { provide: EventReader, useClass: PrismaEventReader },
    { provide: EventSearch, useClass: PrismaEventSearch },
    { provide: EventRepository, useClass: PrismaEventRepository },
    { provide: EventNumbers, useClass: PrismaEventNumbers },
    { provide: EventSlugs, useClass: PrismaEventSlugs },
    ArchiveThemeHandler,
    CorrectThemeHandler,
    DeclareThemeHandler,
    DuplicateThemeHandler,
    GetThemeHandler,
    ListThemesHandler,
    RestoreThemeHandler,
    { provide: ThemeReader, useClass: PrismaThemeReader },
    { provide: ThemeRepository, useClass: PrismaThemeRepository },
    ArchiveVenueHandler,
    CorrectVenueHandler,
    DeclareVenueHandler,
    GetVenueHandler,
    ListVenuesHandler,
    RestoreVenueHandler,
    { provide: VenueReader, useClass: PrismaVenueReader },
    VenueAttendances,
    EventAttendances,
    CopiedSpaces,
    { provide: SpaceHolders, useClass: PrismaSpaceHolders },
    { provide: SpaceChoiceRepository, useClass: PrismaSpaceChoiceRepository },
    GetSpaceChoiceHandler,
    ChooseSpacesHandler,
    { provide: VenueRepository, useClass: PrismaVenueRepository },
    ListPublicEventsHandler,
    ListPublicAddressesHandler,
    ListPublicSalesHandler,
    GetPublicEventHandler,
    GetPublicAvailabilityHandler,
  ],
  // Le journal d'activité suit le même mur, et la médiathèque demande qui
  // montre une image : `appBootstrap/` les relie.
  exports: [CompanyScopes, PosterMediaCarriers],
})
export class FolieEventProgrammeModule {}
