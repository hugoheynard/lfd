import { Module } from "@nestjs/common";

import { ActivityFamiliesModule } from "../activity-families/index.js";
import { PricingModule } from "../pricing/pricing.module.js";
import { AdminNewAccountsController } from "./http/admin-new-accounts.controller.js";
import { AdminOrderRhythmController } from "./http/admin-order-rhythm.controller.js";
import { GetOrderRhythmHandler } from "./application/queries/get-order-rhythm.handler.js";
import { OrderRhythmTallyReader } from "./domain/ports/order-rhythm-tally.reader.js";
import { PrismaOrderRhythmTallyReader } from "./infrastructure/prisma-order-rhythm-tally.reader.js";
import { AdminOrderRemindersController } from "./http/admin-order-reminders.controller.js";
import { GetOrderRemindersHandler } from "./application/queries/get-order-reminders.handler.js";
import { OrderRemindersReader } from "./domain/ports/order-reminders.reader.js";
import { PrismaOrderRemindersReader } from "./infrastructure/prisma-order-reminders.reader.js";
import { GetNewAccountsReadinessHandler } from "./application/queries/get-new-accounts-readiness.handler.js";
import { LiveMercurialeCompanies } from "./domain/ports/live-mercuriale-companies.js";
import { PricingLiveMercurialeCompanies } from "./infrastructure/pricing-live-mercuriale-companies.js";

import { RecomputeGuard } from "../../platform/auth/recompute.guard.js";
import { BookAppointmentHandler } from "./application/commands/book-appointment.handler.js";
import { CancelOwnAppointmentHandler } from "./application/commands/cancel-own-appointment.handler.js";
import { SaveAvailabilityExceptionsHandler } from "./application/commands/save-availability-exceptions.handler.js";
import { SaveAvailabilityHandler } from "./application/commands/save-availability.handler.js";
import { SaveBookingPolicyHandler } from "./application/commands/save-booking-policy.handler.js";
import { ScheduleAppointmentHandler } from "./application/commands/schedule-appointment.handler.js";
import { TransitionAppointmentHandler } from "./application/commands/transition-appointment.handler.js";
import { AddMarketNafHandler } from "./application/commands/add-market-naf.handler.js";
import { AddMarketZoneHandler } from "./application/commands/add-market-zone.handler.js";
import { CaptureLeadHandler } from "./application/commands/capture-lead.handler.js";
import { ChangeLeadStatusHandler } from "./application/commands/change-lead-status.handler.js";
import { RecordCockpitShownHandler } from "./application/commands/record-cockpit-shown.handler.js";
import { RecomputeLeadScoresHandler } from "./application/commands/recompute-lead-scores.handler.js";
import { RefreshMarketHandler } from "./application/commands/refresh-market.handler.js";
import { RemoveMarketNafHandler } from "./application/commands/remove-market-naf.handler.js";
import { RemoveMarketZoneHandler } from "./application/commands/remove-market-zone.handler.js";
import { OnCompanyDeclared } from "./application/handlers/on-company-declared.handler.js";
import { OnCompanyStepReached } from "./application/handlers/on-company-step-reached.handler.js";
import { OnOrderHandedOver } from "./application/handlers/on-order-handed-over.handler.js";
import { OnOrderPlaced } from "./application/handlers/on-order-placed.handler.js";
import { OnOrderAbandoned } from "./application/handlers/on-order-abandoned.handler.js";
import { OnOrderCancelled } from "./application/handlers/on-order-cancelled.handler.js";
import { OnOrderNoShow } from "./application/handlers/on-order-no-show.handler.js";
import { OnOrderReviewWithdrawn } from "./application/handlers/on-order-review-withdrawn.handler.js";
import { OnOrderReviewed } from "./application/handlers/on-order-reviewed.handler.js";
import { OnOrderRevised } from "./application/handlers/on-order-revised.handler.js";
import { OnOrderShortfallDecided } from "./application/handlers/on-order-shortfall-decided.handler.js";
import { OnPackingShortfallReportedActivity } from "./application/handlers/on-packing-shortfall-reported.handler.js";
import { OnOrderBudgetCommitmentCorrected } from "./application/handlers/on-order-budget-commitment-corrected.handler.js";
import { OnOrderInvoiceSeparationChanged } from "./application/handlers/on-order-invoice-separation-changed.handler.js";
import { OnOrderExternalNumberCorrected } from "./application/handlers/on-order-external-number-corrected.handler.js";
import { OnOrderOffered } from "./application/handlers/on-order-offered.handler.js";
import { OnOrderOfferRevalued } from "./application/handlers/on-order-offer-revalued.handler.js";
import { OnOrderReady } from "./application/handlers/on-order-ready.handler.js";
import { OnSubscriptionCreated } from "./application/handlers/on-subscription-created.handler.js";
import { OnGuestAccountClaimed } from "./application/handlers/on-guest-account-claimed.handler.js";
import { OnUserRegistered } from "./application/handlers/on-user-registered.handler.js";
import { OnUserRegisteredLinkLead } from "./application/handlers/on-user-registered-link-lead.handler.js";
import { OnSupportHandled } from "./application/handlers/on-support-handled.handler.js";
import { OnSupportRequested } from "./application/handlers/on-support-requested.handler.js";
import { GetAppointmentHandler } from "./application/queries/get-appointment.handler.js";
import { GetAvailabilityHandler } from "./application/queries/get-availability.handler.js";
import { GetCockpitHandler } from "./application/queries/get-cockpit.handler.js";
import { GetSlotsHandler } from "./application/queries/get-slots.handler.js";
import { ListAppointmentsHandler } from "./application/queries/list-appointments.handler.js";
import { ListMyAppointmentsHandler } from "./application/queries/list-my-appointments.handler.js";
import { GetGrowthStatsHandler } from "./application/queries/get-growth-stats.handler.js";
import { GetMarketAdoptionHandler } from "./application/queries/get-market-adoption.handler.js";
import { GetMarketConfigHandler } from "./application/queries/get-market-config.handler.js";
import { GetMarketSectorsHandler } from "./application/queries/get-market-sectors.handler.js";
import { GetAcquisitionMetricsHandler } from "./application/queries/get-acquisition-metrics.handler.js";
import { GetMarketVolumeHandler } from "./application/queries/get-market-volume.handler.js";
import { GetOrderMetricsHandler } from "./application/queries/get-order-metrics.handler.js";
import { GetPortfolioMetricsHandler } from "./application/queries/get-portfolio-metrics.handler.js";
import { GetSectorRevenueHandler } from "./application/queries/get-sector-revenue.handler.js";
import { GetTerminationStatsHandler } from "./application/queries/get-termination-stats.handler.js";
import { ListActivationsHandler } from "./application/queries/list-activations.handler.js";
import { ListLeadsHandler } from "./application/queries/list-leads.handler.js";
import { ListProspectsHandler } from "./application/queries/list-prospects.handler.js";
import { ActivationReader } from "./domain/ports/activation.reader.js";
import { AppointmentReader } from "./domain/ports/appointment.reader.js";
import { AppointmentRepository } from "./domain/ports/appointment.repository.js";
import { AppointmentBookedAlert } from "./domain/ports/appointment-booked-alert.js";
import { MailAppointmentBookedAlert } from "./infrastructure/mail-appointment-booked-alert.js";
import { AvailabilityStore } from "./domain/ports/availability.store.js";
import { ActivityRecorder } from "./domain/ports/activity-recorder.js";
import { GrowthStatsReader } from "./domain/ports/growth-stats.reader.js";
import { MarketAdoptionReader } from "./domain/ports/market-adoption.reader.js";
import { MarketConfigStore } from "./domain/ports/market-config.store.js";
import { MarketSectorsReader } from "./domain/ports/market-sectors.reader.js";
import { AcquisitionMetricsReader } from "./domain/ports/acquisition-metrics.reader.js";
import { MarketVolumeReader } from "./domain/ports/market-volume.reader.js";
import { OrderMetricsReader } from "./domain/ports/order-metrics.reader.js";
import { PortfolioMetricsReader } from "./domain/ports/portfolio-metrics.reader.js";
import { SectorRevenueReader } from "./domain/ports/sector-revenue.reader.js";
import { TerminationStatsReader } from "./domain/ports/termination-stats.reader.js";
import { MarketDirectory } from "./domain/ports/market-directory.js";
import { LeadEventSource } from "./domain/ports/lead-event-source.js";
import { LeadReader } from "./domain/ports/lead.reader.js";
import { LeadRepository } from "./domain/ports/lead.repository.js";
import { LeadScoreReader } from "./domain/ports/lead-score.reader.js";
import { LeadScoreStore } from "./domain/ports/lead-score.store.js";
import { AdminActivationsController } from "./http/admin-activations.controller.js";
import { AdminSalesOversightController } from "./http/admin-sales-oversight.controller.js";
import { GetSalesOversightHandler } from "./application/queries/get-sales-oversight.handler.js";
import { SalesDayReader } from "./domain/ports/sales-day.reader.js";
import { SalesSheetReader } from "./domain/ports/sales-sheet.reader.js";
import { PrismaSalesDayReader } from "./infrastructure/prisma-sales-day.reader.js";
import { PrismaSalesSheetReader } from "./infrastructure/prisma-sales-sheet.reader.js";
import { AdminAppointmentsController } from "./http/admin-appointments.controller.js";
import { AdminAvailabilityController } from "./http/admin-availability.controller.js";
import { AppointmentsController } from "./http/appointments.controller.js";
import { AdminCockpitController } from "./http/admin-cockpit.controller.js";
import { AdminGrowthController } from "./http/admin-growth.controller.js";
import { AdminOrderAdoptionController } from "./http/admin-order-adoption.controller.js";
import { GetOrderAdoptionTrendHandler } from "./application/queries/get-order-adoption-trend.handler.js";
import { GetOrderAdoptionHandler } from "./application/queries/get-order-adoption.handler.js";
import { OrderAdoptionReader } from "./domain/ports/order-adoption.reader.js";
import { PrismaOrderAdoptionReader } from "./infrastructure/prisma-order-adoption.reader.js";
import { AdminBasketController } from "./http/admin-basket.controller.js";
import { GetBasketReportHandler } from "./application/queries/get-basket-report.handler.js";
import { GetBasketTrendHandler } from "./application/queries/get-basket-trend.handler.js";
import { BasketReader } from "./domain/ports/basket.reader.js";
import { PrismaBasketReader } from "./infrastructure/prisma-basket.reader.js";
import { AdminRevenueReportController } from "./http/admin-revenue-report.controller.js";
import { AdminProductSalesController } from "./http/admin-product-sales.controller.js";
import { GetProductSalesHandler } from "./application/queries/get-product-sales.handler.js";
import { ProductSalesReader } from "./domain/ports/product-sales.reader.js";
import { PrismaProductSalesReader } from "./infrastructure/prisma-product-sales.reader.js";
import { AdminProductInsightsController } from "./http/admin-product-insights.controller.js";
import { GetProductCompanionsHandler } from "./application/queries/get-product-companions.handler.js";
import { GetProductSalesTrendHandler } from "./application/queries/get-product-sales-trend.handler.js";
import { SearchProductsHandler } from "./application/queries/search-products.handler.js";
import { ProductCompanionsReader } from "./domain/ports/product-companions.reader.js";
import { ProductFinder } from "./domain/ports/product-finder.js";
import { ProductSalesTrendReader } from "./domain/ports/product-sales-trend.reader.js";
import { PrismaProductCompanionsReader } from "./infrastructure/prisma-product-companions.reader.js";
import { PrismaProductFinder } from "./infrastructure/prisma-product.finder.js";
import { PrismaProductSalesTrendReader } from "./infrastructure/prisma-product-sales-trend.reader.js";
import { AdminProductTrendController } from "./http/admin-product-trend.controller.js";
import { GetProductTrendHandler } from "./application/queries/get-product-trend.handler.js";
import { GetProductClientsHandler } from "./application/queries/get-product-clients.handler.js";
import { GetDormantProductsHandler } from "./application/queries/get-dormant-products.handler.js";
import { ProductTrendReader } from "./domain/ports/product-trend.reader.js";
import { ProductClientsReader } from "./domain/ports/product-clients.reader.js";
import { DormantProductsReader } from "./domain/ports/dormant-products.reader.js";
import { PrismaProductTrendReader } from "./infrastructure/prisma-product-trend.reader.js";
import { PrismaProductClientsReader } from "./infrastructure/prisma-product-clients.reader.js";
import { PrismaDormantProductsReader } from "./infrastructure/prisma-dormant-products.reader.js";
import { GetRevenueBarsHandler } from "./application/queries/get-revenue-bars.handler.js";
import { GetRevenueReportHandler } from "./application/queries/get-revenue-report.handler.js";
import { GetRevenuePaymentModesHandler } from "./application/queries/get-revenue-payment-modes.handler.js";
import { GetRevenuePaymentModesTrendHandler } from "./application/queries/get-revenue-payment-modes-trend.handler.js";
import { PaymentModeTalliesReader } from "./domain/ports/payment-mode-tallies.reader.js";
import { PrismaPaymentModeTalliesReader } from "./infrastructure/prisma-payment-mode-tallies.reader.js";
import { RevenueReportReader } from "./domain/ports/revenue-report.reader.js";
import { PrismaRevenueReportReader } from "./infrastructure/prisma-revenue-report.reader.js";
import { AdminMadeToOrderReportsController } from "./http/admin-made-to-order-reports.controller.js";
import { AdminShopTillOrdersController } from "./http/admin-shop-till-orders.controller.js";
import { GetShopTillOrdersReportHandler } from "./application/queries/get-shop-till-orders-report.handler.js";
import { ShopTillOrdersReader } from "./domain/ports/shop-till-orders.reader.js";
import { PrismaShopTillOrdersReader } from "./infrastructure/prisma-shop-till-orders.reader.js";
import { GetMadeToOrderByClientHandler } from "./application/queries/get-made-to-order-by-client.handler.js";
import { GetMadeToOrderMonthlyHandler } from "./application/queries/get-made-to-order-monthly.handler.js";
import { MadeToOrderClientReader } from "./domain/ports/made-to-order-client.reader.js";
import { MadeToOrderMonthlyReader } from "./domain/ports/made-to-order-monthly.reader.js";
import { PrismaMadeToOrderClientReader } from "./infrastructure/prisma-made-to-order-client.reader.js";
import { PrismaMadeToOrderMonthlyReader } from "./infrastructure/prisma-made-to-order-monthly.reader.js";
import { AdminLeadsController } from "./http/admin-leads.controller.js";
import { AdminMarketController } from "./http/admin-market.controller.js";
import { AdminProspectsController } from "./http/admin-prospects.controller.js";
import { AdminRecomputeController } from "./http/admin-recompute.controller.js";
import { PrismaActivationReader } from "./infrastructure/prisma-activation.reader.js";
import { PrismaActivityRecorder } from "./infrastructure/prisma-activity-recorder.js";
import { AppConfig } from "../../platform/config/app-config.js";
import { JournalFactCheck } from "../../platform/journal/journal-fact-check.js";
import { PrismaActorNamer } from "./infrastructure/prisma-actor-namer.js";
import { CompanyNamer } from "./domain/ports/company-namer.js";
import { PrismaCompanyNamer } from "./infrastructure/prisma-company-namer.js";
import { ArchivedCompaniesReader } from "./domain/ports/archived-companies.reader.js";
import { PrismaArchivedCompaniesReader } from "./infrastructure/prisma-archived-companies.reader.js";
import { CustomerNamer } from "./domain/ports/customer-namer.js";
import { PrismaCustomerNamer } from "./infrastructure/prisma-customer-namer.js";
import { ActivityJournalReader } from "./domain/ports/activity-journal.reader.js";
import { PrismaActivityJournalReader } from "./infrastructure/prisma-activity-journal.reader.js";
import { AdminActivityController } from "./http/admin-activity.controller.js";
import { ReadActivityJournalHandler } from "./application/queries/read-activity-journal.handler.js";
import { AdminTaxActivityController } from "./http/admin-tax-activity.controller.js";
import { ReadTaxActivityJournalHandler } from "./application/queries/read-tax-activity-journal.handler.js";
import { ActorNamer } from "./domain/ports/actor-namer.js";
import { PrismaAppointmentReader } from "./infrastructure/prisma-appointment.reader.js";
import { PrismaAppointmentRepository } from "./infrastructure/prisma-appointment.repository.js";
import { PrismaAvailabilityStore } from "./infrastructure/prisma-availability.store.js";
import { PrismaGrowthStatsReader } from "./infrastructure/prisma-growth-stats.reader.js";
import { PrismaLeadEventSource } from "./infrastructure/prisma-lead-event-source.js";
import { PrismaMarketAdoptionReader } from "./infrastructure/prisma-market-adoption.reader.js";
import { PrismaMarketConfigStore } from "./infrastructure/prisma-market-config.store.js";
import { PrismaMarketSectorsReader } from "./infrastructure/prisma-market-sectors.reader.js";
import { PrismaAcquisitionMetricsReader } from "./infrastructure/prisma-acquisition-metrics.reader.js";
import { PrismaMarketVolumeReader } from "./infrastructure/prisma-market-volume.reader.js";
import { PrismaOrderMetricsReader } from "./infrastructure/prisma-order-metrics.reader.js";
import { PrismaPortfolioMetricsReader } from "./infrastructure/prisma-portfolio-metrics.reader.js";
import { PrismaSectorRevenueReader } from "./infrastructure/prisma-sector-revenue.reader.js";
import { PrismaTerminationStatsReader } from "./infrastructure/prisma-termination-stats.reader.js";
import { RechercheEntreprisesDirectory } from "./infrastructure/recherche-entreprises.directory.js";
import { PrismaLeadReader } from "./infrastructure/prisma-lead.reader.js";
import { PrismaLeadRepository } from "./infrastructure/prisma-lead.repository.js";
import { PrismaLeadScoreReader } from "./infrastructure/prisma-lead-score.reader.js";
import { PrismaLeadScoreStore } from "./infrastructure/prisma-lead-score.store.js";
import { CompanySnapshotModule } from "../shared/company-snapshot/company-snapshot.module.js";

/**
 * Module **croissance** (`growth/`) — cross-domain. Il héberge le **journal
 * d'événements** (`ActivityRecorder`) et ses **abonnés** (`@EventsHandler`) qui
 * mappent les événements de domaine des autres contextes → lignes de journal.
 *
 * Il ne dépend d'AUCUNE table ni agrégat voisin : uniquement des **classes
 * d'événements** (le contrat) + les fondations (`Clock`, `IdGenerator`,
 * RequestContext), déjà globales. `CqrsModule` branche la découverte des abonnés.
 */
@Module({
  // Les prix publient la mercuriale en vigueur ; la croissance la lit par son port.
  // Les familles d'activité publient leur catalogue ; le CA par activité le lit.
  imports: [ActivityFamiliesModule, CompanySnapshotModule, PricingModule],
  controllers: [
    AdminNewAccountsController,
    AdminOrderRemindersController,
    AdminOrderRhythmController,
    AdminProspectsController,
    AdminActivationsController,
    AdminSalesOversightController,
    AdminRecomputeController,
    AdminCockpitController,
    AdminLeadsController,
    AdminGrowthController,
    AdminMadeToOrderReportsController,
    AdminRevenueReportController,
    AdminBasketController,
    AdminProductSalesController,
    AdminProductInsightsController,
    AdminProductTrendController,
    AdminOrderAdoptionController,
    AdminShopTillOrdersController,
    AdminMarketController,
    AdminAppointmentsController,
    AdminAvailabilityController,
    AppointmentsController,
    // Le journal traverse tous les modules, mais la table qui le porte vit ici :
    // sa surface de lecture aussi, tant que le journal n'a pas été promu en
    // `platform/` (cf. `pim/journal/pim-journal.ts`).
    AdminActivityController,
    // Sa tranche fiscale, sous `pim_tax:write` : la comptabilité relit ce
    // qu'elle écrit sans recevoir le journal entier (lot 4, 2026-09-19).
    AdminTaxActivityController,
  ],
  providers: [
    { provide: ActivityRecorder, useClass: PrismaActivityRecorder },
    // La vérification à l'écriture : stricte sous les harnais de test,
    // indulgente en production (D2 du plan des phrases du journal).
    {
      provide: JournalFactCheck,
      useFactory: (config: AppConfig) => new JournalFactCheck(config.journalFactsStrict()),
      inject: [AppConfig],
    },
    { provide: ActorNamer, useClass: PrismaActorNamer },
    { provide: CompanyNamer, useClass: PrismaCompanyNamer },
    { provide: ArchivedCompaniesReader, useClass: PrismaArchivedCompaniesReader },
    { provide: CustomerNamer, useClass: PrismaCustomerNamer },
    { provide: ActivityJournalReader, useClass: PrismaActivityJournalReader },
    ReadActivityJournalHandler,
    ReadTaxActivityJournalHandler,
    { provide: ActivationReader, useClass: PrismaActivationReader },
    { provide: SalesSheetReader, useClass: PrismaSalesSheetReader },
    GetNewAccountsReadinessHandler,
    { provide: OrderRemindersReader, useClass: PrismaOrderRemindersReader },
    GetOrderRemindersHandler,
    { provide: OrderRhythmTallyReader, useClass: PrismaOrderRhythmTallyReader },
    GetOrderRhythmHandler,
    { provide: LiveMercurialeCompanies, useClass: PricingLiveMercurialeCompanies },
    { provide: SalesDayReader, useClass: PrismaSalesDayReader },
    GetSalesOversightHandler,
    { provide: LeadEventSource, useClass: PrismaLeadEventSource },
    { provide: LeadScoreStore, useClass: PrismaLeadScoreStore },
    { provide: LeadScoreReader, useClass: PrismaLeadScoreReader },
    { provide: LeadRepository, useClass: PrismaLeadRepository },
    { provide: LeadReader, useClass: PrismaLeadReader },
    { provide: GrowthStatsReader, useClass: PrismaGrowthStatsReader },
    { provide: MarketConfigStore, useClass: PrismaMarketConfigStore },
    { provide: MarketDirectory, useClass: RechercheEntreprisesDirectory },
    { provide: MarketAdoptionReader, useClass: PrismaMarketAdoptionReader },
    { provide: MarketSectorsReader, useClass: PrismaMarketSectorsReader },
    { provide: MarketVolumeReader, useClass: PrismaMarketVolumeReader },
    { provide: OrderMetricsReader, useClass: PrismaOrderMetricsReader },
    { provide: PortfolioMetricsReader, useClass: PrismaPortfolioMetricsReader },
    { provide: AcquisitionMetricsReader, useClass: PrismaAcquisitionMetricsReader },
    { provide: SectorRevenueReader, useClass: PrismaSectorRevenueReader },
    { provide: PaymentModeTalliesReader, useClass: PrismaPaymentModeTalliesReader },
    { provide: BasketReader, useClass: PrismaBasketReader },
    { provide: RevenueReportReader, useClass: PrismaRevenueReportReader },
    { provide: ProductSalesReader, useClass: PrismaProductSalesReader },
    { provide: ProductSalesTrendReader, useClass: PrismaProductSalesTrendReader },
    { provide: ProductCompanionsReader, useClass: PrismaProductCompanionsReader },
    { provide: ProductFinder, useClass: PrismaProductFinder },
    { provide: ProductTrendReader, useClass: PrismaProductTrendReader },
    { provide: ProductClientsReader, useClass: PrismaProductClientsReader },
    { provide: DormantProductsReader, useClass: PrismaDormantProductsReader },
    { provide: OrderAdoptionReader, useClass: PrismaOrderAdoptionReader },
    { provide: MadeToOrderMonthlyReader, useClass: PrismaMadeToOrderMonthlyReader },
    { provide: MadeToOrderClientReader, useClass: PrismaMadeToOrderClientReader },
    { provide: ShopTillOrdersReader, useClass: PrismaShopTillOrdersReader },
    { provide: TerminationStatsReader, useClass: PrismaTerminationStatsReader },
    { provide: AvailabilityStore, useClass: PrismaAvailabilityStore },
    { provide: AppointmentRepository, useClass: PrismaAppointmentRepository },
    { provide: AppointmentReader, useClass: PrismaAppointmentReader },
    { provide: AppointmentBookedAlert, useClass: MailAppointmentBookedAlert },
    RecomputeGuard,
    RecomputeLeadScoresHandler,
    RecordCockpitShownHandler,
    CaptureLeadHandler,
    ChangeLeadStatusHandler,
    GetCockpitHandler,
    GetGrowthStatsHandler,
    GetMarketConfigHandler,
    GetMarketAdoptionHandler,
    GetMarketSectorsHandler,
    GetMarketVolumeHandler,
    GetOrderMetricsHandler,
    GetPortfolioMetricsHandler,
    GetAcquisitionMetricsHandler,
    GetSectorRevenueHandler,
    GetMadeToOrderMonthlyHandler,
    GetRevenueReportHandler,
    GetBasketReportHandler,
    GetBasketTrendHandler,
    GetProductSalesHandler,
    GetProductSalesTrendHandler,
    GetProductCompanionsHandler,
    SearchProductsHandler,
    GetProductTrendHandler,
    GetProductClientsHandler,
    GetDormantProductsHandler,
    GetRevenueBarsHandler,
    GetRevenuePaymentModesHandler,
    GetRevenuePaymentModesTrendHandler,
    GetOrderAdoptionHandler,
    GetOrderAdoptionTrendHandler,
    GetMadeToOrderByClientHandler,
    GetShopTillOrdersReportHandler,
    GetTerminationStatsHandler,
    AddMarketZoneHandler,
    RemoveMarketZoneHandler,
    AddMarketNafHandler,
    RemoveMarketNafHandler,
    RefreshMarketHandler,
    ListLeadsHandler,
    ListProspectsHandler,
    ListActivationsHandler,
    OnOrderPlaced,
    OnOrderReady,
    OnOrderAbandoned,
    OnOrderCancelled,
    OnOrderNoShow,
    OnOrderReviewed,
    OnOrderReviewWithdrawn,
    OnOrderRevised,
    OnOrderShortfallDecided,
    OnPackingShortfallReportedActivity,
    OnOrderBudgetCommitmentCorrected,
    OnOrderInvoiceSeparationChanged,
    OnOrderExternalNumberCorrected,
    OnOrderOffered,
    OnOrderOfferRevalued,
    OnOrderHandedOver,
    OnCompanyDeclared,
    OnCompanyStepReached,
    OnSubscriptionCreated,
    OnUserRegistered,
    OnUserRegisteredLinkLead,
    OnGuestAccountClaimed,
    OnSupportRequested,
    OnSupportHandled,
    SaveAvailabilityHandler,
    SaveAvailabilityExceptionsHandler,
    SaveBookingPolicyHandler,
    GetAppointmentHandler,
    GetAvailabilityHandler,
    GetSlotsHandler,
    BookAppointmentHandler,
    ScheduleAppointmentHandler,
    TransitionAppointmentHandler,
    CancelOwnAppointmentHandler,
    ListAppointmentsHandler,
    ListMyAppointmentsHandler,
  ],
  // Le port de LECTURE du journal : l'historique des publications des textes
  // de la boutique le lit sous le droit de la vitrine (`lafoliecoffee/shop-copy`).
  exports: [ActivityRecorder, ActivityJournalReader],
})
export class GrowthModule {}
