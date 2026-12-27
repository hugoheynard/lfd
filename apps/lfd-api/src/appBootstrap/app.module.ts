import { type MiddlewareConsumer, Module, type NestModule } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { AppController } from "./app.controller.js";
import { AppService } from "./app.service.js";
import { cacheControlByDefault } from "../platform/security/cache-control-by-default.middleware.js";
import { AccountModule } from "../lafoliecoffee/account/account.module.js";
import { PricingFollowJournalModule } from "./wiring/lafoliecoffee/pricing-follow-journal.module.js";
import { SiteMandateRevocationModule } from "./wiring/lafoliecoffee/site-mandate-revocation.module.js";
import { PublicPayerOpeningModule } from "./wiring/lafoliecoffee/public-payer-opening.module.js";
import { AccountPaymentOpeningModule } from "./wiring/lafoliecoffee/account-payment-opening.module.js";
import { CounterPayerOpeningModule } from "./wiring/lafoliecoffee/counter-payer-opening.module.js";
import { CounterAccountOrdersModule } from "./wiring/lafoliecoffee/counter-account-orders.module.js";
import { CommitmentTimingModule } from "./wiring/lafoliecoffee/commitment-timing.module.js";
import { NegotiatedScopeModule } from "./wiring/lafoliecoffee/negotiated-scope.module.js";
import { PeriodQuoteCommitmentModule } from "./wiring/lafoliecoffee/period-quote-commitment.module.js";
import { QuoteMercurialeModule } from "./wiring/lafoliecoffee/quote-mercuriale.module.js";
import { PayerCommitmentRequirementsModule } from "./wiring/lafoliecoffee/payer-commitment-requirements.module.js";
import { ExternalOrderNumberPolicyModule } from "./wiring/lafoliecoffee/external-order-number-policy.module.js";
import { SeparateInvoiceChoicePolicyModule } from "./wiring/lafoliecoffee/separate-invoice-choice-policy.module.js";
import { AlertsModule } from "../lafoliecoffee/alerts/alerts.module.js";
import { ClientNotesModule } from "../lafoliecoffee/client-notes/client-notes.module.js";
import { SubAccountNoticesModule } from "../lafoliecoffee/sub-account-notices/sub-account-notices.module.js";
import { InHouseRecapsModule } from "../lafoliecoffee/in-house-recaps/in-house-recaps.module.js";
import { ShopFavoritesModule } from "../lafoliecoffee/shop-favorites/shop-favorites.module.js";
import { ReportingModule } from "../lafoliecoffee/reporting/reporting.module.js";
import { DeliveryZonesModule } from "../lafoliecoffee/delivery-zones/delivery-zones.module.js";
import { DeliveryAvailabilityModule } from "../lafoliecoffee/delivery-availability/delivery-availability.module.js";
import { ContactModule } from "../lafoliecoffee/contact/contact.module.js";
import { RecommendationsModule } from "../lafoliecoffee/recommendations/recommendations.module.js";
import { AudiencesModule } from "../lafoliecoffee/audiences/audiences.module.js";
import { OrderOpeningModule } from "../lafoliecoffee/order-opening/order-opening.module.js";
import { CommerceOperationsModule } from "../lafoliecoffee/operations/operations.module.js";
import { BundlesModule } from "../lafoliecoffee/bundles/bundles.module.js";
import { FeatureAccessModule } from "../lafoliecoffee/feature-access/feature-access.module.js";
import { PlatformContentModule } from "../lafoliecoffee/content/content.module.js";
import { VitrineModule } from "../lafoliecoffee/vitrine/vitrine.module.js";
import { ShopCopyModule } from "../lafoliecoffee/shop-copy/shop-copy.module.js";
import { MailCopyModule } from "../mail/copy/mail-copy.module.js";
import { MailChartersModule } from "../mail/charters/mail-charters.module.js";
import { MailSendersModule } from "../mail/senders/mail-senders.module.js";
import { MailSendsModule } from "../mail/sends/mail-sends.module.js";
import { MailMarketingModule } from "../mail/marketing/mail-marketing.module.js";
import { MailMarketingAdminModule } from "../mail/marketing/mail-marketing-admin.module.js";
import { MailDocumentsModule } from "../mail/documents/mail-documents.module.js";
import { GrowthModule } from "../lafoliecoffee/growth/growth.module.js";
import { OrdersModule } from "../lafoliecoffee/orders/orders.module.js";
import { PricerModule } from "../lafoliecoffee/pricing/pricer.module.js";
import { PricingAdminModule } from "../lafoliecoffee/pricing/pricing-admin.module.js";
import { PriceGridModule } from "../lafoliecoffee/pricing/price-grid.module.js";
import { PromotionsModule } from "../lafoliecoffee/promotions/promotions.module.js";
import { OrderPricingModule } from "../lafoliecoffee/orders/order-pricing.module.js";
import { AccountingModule } from "../lafoliecoffee/accounting/accounting.module.js";
import { PaymentsModule } from "../lafoliecoffee/payments/payments.module.js";
import { CardPaymentModule } from "../payment/card/card-payment.module.js";
import { CardPaymentFeedModule } from "./wiring/payment/card-payment-feed.module.js";
import { PaymentEntityReadingsModule } from "./wiring/payment/payment-entity-readings.module.js";
import { PayLinkModule } from "../payment/link/pay-link.module.js";
import { PayLinkFeedModule } from "./wiring/payment/pay-link-feed.module.js";
import { BankTransferModule } from "../payment/transfer/bank-transfer.module.js";
import { LoyaltyModule } from "../lafoliecoffee/loyalty/loyalty.module.js";
import { DevModule } from "../dev/dev.module.js";
import { OrderCutoffsModule } from "../lafoliecoffee/order-cutoffs/order-cutoffs.module.js";
import { OrderWaiversModule } from "../lafoliecoffee/order-waivers/order-waivers.module.js";
import { ResupplyModule } from "../lafoliecoffee/resupply/resupply.module.js";
import { CatalogModule } from "../lafoliecoffee/catalog/catalog.module.js";
import { OpsModule } from "../ops/ops.module.js";
import { AgentReadsModule } from "../platform/agent-reads/agent-reads.module.js";
import { PimModule } from "../pim/pim.module.js";
import { HandoverModule } from "../handover/handover.module.js";
import { ProductionModule } from "../production/production.module.js";
import { HandoverFeedModule } from "./wiring/handover/handover-feed.module.js";
import { DeliveryModule } from "../delivery/delivery.module.js";
import { DeliveryFeedModule } from "./wiring/delivery/delivery-feed.module.js";
import { ProductionDeliveryFeedModule } from "./wiring/production/production-delivery-feed.module.js";
import { DeliveryHandoverFeedModule } from "./wiring/delivery/delivery-handover-feed.module.js";
import { CommerceCounterHandoverModule } from "./wiring/handover/commerce-counter-handover.module.js";
import { CommerceHandoverAdjustmentModule } from "./wiring/handover/commerce-handover-adjustment.module.js";
import { CommerceStopAdjustmentModule } from "./wiring/delivery/commerce-stop-adjustment.module.js";
import { DeliveryRoundPlacementsModule } from "./wiring/delivery/delivery-round-placements.module.js";
import { DeliveryTransferCounterModule } from "./wiring/delivery/delivery-transfer-counter.module.js";
import { DebtorMandateModule } from "./wiring/lafoliecoffee/debtor-mandate.module.js";
import { LoyaltyVoucherModule } from "./wiring/lafoliecoffee/loyalty-voucher.module.js";
import { OrderGiftsWiringModule } from "./wiring/lafoliecoffee/order-gifts.module.js";
import { GiftValuesModule } from "./wiring/lafoliecoffee/gift-values.module.js";
import { PromotionFulfillmentTargetsModule } from "./wiring/lafoliecoffee/promotion-fulfillment-targets.module.js";
import { AccountOrderEngagementModule } from "./wiring/lafoliecoffee/account-order-engagement.module.js";
import { DeliveryNotePlanningModule } from "./wiring/packing/delivery-note-planning.module.js";
import { OrderAdjustmentReadingsModule } from "./wiring/lafoliecoffee/order-adjustment-readings.module.js";
import { IssuedMandatesModule } from "./wiring/lafoliecoffee/issued-mandates.module.js";
import { ProductionFeedModule } from "./wiring/production/production-feed.module.js";
import { PackingModule } from "../packing/packing.module.js";
import { MailModule } from "../mail/mail.module.js";
import { LegalEntitiesModule } from "../legal-entities/legal-entities.module.js";
import { LegalTextsModule } from "../legal-texts/legal-texts.module.js";
import { InvoicingModule } from "../invoicing/invoicing.module.js";
import { SeatingModule } from "../seating/seating.module.js";
import { SeatingGuestsModule } from "./wiring/seating/seating-guests.module.js";
import { SeatingApplicationsModule } from "./wiring/seating/seating-applications.module.js";
import { FolieEventModule } from "../folie-event/folie-event.module.js";
import { FolieShopModule } from "../folie-shop/folie-shop.module.js";
import { ShopCartModule } from "../shop-cart/shop-cart.module.js";
import { AccountFeatureLevelsModule } from "./wiring/lafoliecoffee/account-feature-levels.module.js";
import { ParticularNoShowCountsModule } from "./wiring/lafoliecoffee/particular-no-show-counts.module.js";
import { CompanyHasOrdersModule } from "./wiring/lafoliecoffee/company-has-orders.module.js";
import { CustomersExportModule } from "./wiring/lafoliecoffee/customers-export.module.js";
import { PackingFeedModule } from "./wiring/production/packing-feed.module.js";
import { ShelfDrawsFeedModule } from "./wiring/lafoliecoffee/shelf-draws-feed.module.js";
import { ResupplyArrivalFeedModule } from "./wiring/lafoliecoffee/resupply-arrival-feed.module.js";
import { PackingCommerceFeedModule } from "./wiring/packing/packing-commerce-feed.module.js";
import { AllergenChoicesModule } from "./wiring/allergens/allergen-choices.module.js";
import { AllergenListFollowerModule } from "./wiring/allergens/allergen-list-follower.module.js";
import { CitedAllergensFeedModule } from "./wiring/pim/cited-allergens-feed.module.js";
import { CitedProductExistenceFeedModule } from "./wiring/pim/cited-product-existence-feed.module.js";
import { VatRateUsageFeedModule } from "./wiring/pim/vat-rate-usage-feed.module.js";
import { OptionGroupHoldersFeedModule } from "./wiring/pim/option-group-holders-feed.module.js";
import { SalesContextUsageFeedModule } from "./wiring/pim/sales-context-usage-feed.module.js";
import { OrderTimeLimitTargetsFeedModule } from "./wiring/pim/order-time-limit-targets-feed.module.js";
import { ProductionDeskFeedModule } from "./wiring/production/production-desk-feed.module.js";
import { PlanVersionPaperFeedModule } from "./wiring/production/plan-version-paper-feed.module.js";
import { PackingDeliveryFeedModule } from "./wiring/packing/packing-delivery-feed.module.js";
import { GeneralOrderCutoffModule } from "./wiring/pim/general-order-cutoff.module.js";
import { SaleReferenceUsageModule } from "./wiring/pim/sale-reference-usage.module.js";
import { FolieShopImageLibraryModule } from "./wiring/folie-shop/folie-shop-image-library.module.js";
import { ImageCatalogueModule } from "./wiring/pim/image-catalogue.module.js";
import { MediaLibraryCensusModule } from "./wiring/platform/media-library-census.module.js";
import { PostDeployOperationsModule } from "./wiring/platform/post-deploy-operations.module.js";
import { MailBacklogReadingsModule } from "./wiring/ops/mail-backlog-readings.module.js";
import { MailDeliveryTallyModule } from "./wiring/platform/mail-delivery-tally.module.js";
import { MediaCarriersModule } from "./wiring/media/media-carriers.module.js";
import { OperationImageLibraryModule } from "./wiring/lafoliecoffee/operation-image-library.module.js";
import { JournalModule } from "./wiring/platform/journal.module.js";
import { ShelfChangesModule } from "./wiring/lafoliecoffee/shelf-changes.module.js";
import { PublicSettingsEdgeCacheModule } from "./wiring/platform/public-settings-edge-cache.module.js";
import { ShopShelfCacheModule } from "./wiring/platform/shop-shelf-cache.module.js";
import { DayVersionSourcesModule } from "./wiring/platform/day-version-sources.module.js";
import { StaffAccessModule } from "./wiring/platform/staff-access.module.js";
import { JournalCompanyWallsModule } from "./wiring/lafoliecoffee/journal-company-walls.module.js";
import { FolieEventPosterLibraryModule } from "./wiring/folie-event/folie-event-poster-library.module.js";
import { FolieEventPriceHistoryModule } from "./wiring/folie-event/folie-event-price-history.module.js";
import { PickupAddressesModule } from "../lafoliecoffee/pickup-addresses/pickup-addresses.module.js";
import { StorefrontModule } from "../lafoliecoffee/storefront/storefront.module.js";
import { StaffNotificationsModule } from "../staff/notifications/staff-notifications.module.js";
import { StaffUsersModule } from "../staff/staff.module.js";
import { StaffAuthorsModule } from "../staff/directory/staff-authors.module.js";
import { RecurringModule } from "../recurring/recurring.module.js";
import { RecurringFeedModule } from "./wiring/recurring/recurring-feed.module.js";
import { EventsBlockModule } from "../events/events.module.js";
import { EventsCommerceFeedModule } from "./wiring/events/events-commerce-feed.module.js";
import { EventsFeedModule } from "./wiring/production/events-feed.module.js";
import { AuthModule } from "../platform/auth/auth.module.js";
import { AppConfigModule } from "../platform/config/config.module.js";
import { envFilePaths } from "../platform/config/env-readers.js";
import { BusModule } from "../platform/bus/bus.module.js";
import { ContextModule } from "../platform/context/context.module.js";
import { MetricsModule } from "../platform/metrics/metrics.module.js";
import { StampedCacheModule } from "../platform/cache/stamped-cache.module.js";
import { EventsModule } from "../platform/events/events.module.js";
import { OutboxModule } from "../platform/outbox/outbox.module.js";
import { IntentModule } from "../platform/intent/intent.module.js";
import { IdentityModule } from "../platform/identity/identity.module.js";
import { LoggingModule } from "../platform/logging/logging.module.js";
import { StartupModule } from "../platform/startup/startup.module.js";
import { MailerModule } from "../platform/mailer/mailer.module.js";
import { MailCopySourceModule } from "./wiring/platform/mail-copy-source.module.js";
import { InboundMailSinkModule } from "./wiring/platform/inbound-mail-sink.module.js";
import { DatabaseModule } from "../platform/database/database.module.js";
import { SecurityModule } from "../platform/security/security.module.js";
import { APP_GUARD } from "@nestjs/core";
import { serverTiming } from "../platform/metrics/server-timing.js";
import { AuthGuard } from "../platform/auth/auth.guard.js";
import { DevImpersonation } from "../platform/auth/dev-impersonation.js";

@Module({
  imports: [
    // En premier : charge les fichiers d'environnement dans process.env AVANT
    // que les providers d'infra (DB, Auth) ne lisent leur configuration à
    // l'instanciation. `prisma.config.ts` ne charge dotenv que pour la CLI
    // Prisma — le runtime de l'app a besoin de son propre chargement.
    // Deux fichiers en développement : `.env` (secrets, machine) par-dessus
    // `.env.development` (coordonnées de l'infra dockerisée) — cf. envFilePaths.
    ConfigModule.forRoot({ isGlobal: true, envFilePath: envFilePaths() }),
    // Puis notre passerelle typée : le seul accès autorisé à l'environnement.
    AppConfigModule,
    // Fondations cross-cutting (@Global) : ports Clock + IdGenerator. Tôt, car
    // tout contexte métier en aval en dépend (temps métier, ids ULID).
    // Les bus CQRS (@Global) : les contextes les injectent sans réimporter.
    BusModule,
    ContextModule,
    MetricsModule,
    StampedCacheModule,
    // Publication d'événements de domaine (@Global) : bus cqrs derrière un port
    // injectable. Les émetteurs publient, le journal croissance écoute.
    EventsModule,
    OutboxModule,
    // Les intentions des gestes du staff (@Global) : un double clic ne
    // réexécute rien (plan `plan-service-e-mails.md`, revue, cas 4).
    IntentModule,
    IdentityModule,
    StartupModule,
    LoggingModule,
    MailerModule,
    DatabaseModule,
    // AVANT AuthModule : le ThrottlerGuard (APP_GUARD) doit s'exécuter en premier
    // pour rejeter un flood en 429 avant tout travail d'authentification.
    SecurityModule,
    AuthModule,
    // Config globale (feature flags d'activation) — avant les contextes qui la lisent.
    // L'outillage de développement (rechargement du jeu de données). Monté
    // partout ; c'est le service qui refuse toute base non locale — cf.
    // `dev.module.ts` sur pourquoi la serrure n'est pas ici.
    DevModule,
    OrderCutoffsModule,
    OrderWaiversModule,
    ResupplyModule,
    PickupAddressesModule,
    // La vitrine : les pages composées de la boutique, et leur éditeur.
    StorefrontModule,
    CatalogModule,
    // Les opérations datées, ÉCRITES au commerce (lot 1 de
    // plan-l-operation-passe-au-commerce.md) — routes fermées jusqu'à la bascule.
    CommerceOperationsModule,
    // Les formules — leur composition seule, à l'admin (plan des formules, F2a).
    BundlesModule,
    DeliveryZonesModule,
    // À qui la livraison est proposée — lu par la caisse et le devis.
    DeliveryAvailabilityModule,
    OrderOpeningModule,
    // « Nous écrire » : objets, carte de contact, messages (demandes-clients.md).
    ContactModule,
    RecommendationsModule,
    AudiencesModule,
    // L'accès aux fonctionnalités : ce qu'on peut faire de la boutique, réglé en admin.
    FeatureAccessModule,
    PlatformContentModule,
    ShopCopyModule,
    // Les textes des e-mails, et leur publié relié au mailer (plan des textes
    // des e-mails, E2) : le port est au mailer, le cache au contexte.
    MailCopyModule,
    MailCopySourceModule,
    // S4c (plan de l'éditeur par blocs) : les documents des e-mails.
    MailDocumentsModule,
    // C1 (même plan, § 25) : les chartes des espaces d'e-mails.
    MailChartersModule,
    // C3 (même plan, § 25) : l'identité d'envoi de chaque espace.
    MailSendersModule,
    MailSendsModule,
    // U2 (plan de désinscription) : le registre de préférence marketing,
    // la page publique de désinscription et le canal `MarketingConsent`.
    MailMarketingModule,
    MailMarketingAdminModule,
    InboundMailSinkModule,
    VitrineModule,
    // Annuaire back-office (isolé, source de vérité locale).
    StaffUsersModule,
    // La résolution d'accès staff, reliée : le port est technique, l'adaptateur
    // lit l'annuaire, et seule la racine voit les deux.
    StaffAccessModule,
    // Cloche du back-office (@Global) : socle générique dont les alertes sont le
    // premier consommateur, J2 (RDV, demandes de contact) le second.
    StaffNotificationsModule,
    // Nommer l'auteur d'un acte staff (@Global) : id de fiche, `sub` actuel ou
    // ancien — pour tous les blocs qui servent un auteur au back-office.
    StaffAuthorsModule,
    // Le référentiel produit — même processus, **sa** base (cf. PimDatabaseModule),
    // ses routes sous `pim/`.
    OpsModule,
    AgentReadsModule,
    PimModule,
    // Le fil entre les deux, relié ici : le port est au PIM, l'adaptateur à la
    // plateforme, et seule la racine a le droit de les voir tous les deux.
    // Le fil des images : le port que le référentiel déclare, branché sur
    // l'adaptateur de la médiathèque.
    ImageCatalogueModule,
    FolieShopImageLibraryModule,
    GeneralOrderCutoffModule,
    SaleReferenceUsageModule,
    // Le même fonds, décrit aux opérations du commerce (`b2b → media` interdit).
    OperationImageLibraryModule,
    MediaLibraryCensusModule,
    PostDeployOperationsModule,
    MailBacklogReadingsModule,
    MailDeliveryTallyModule,
    MediaCarriersModule,
    JournalModule,
    // Le signal « un rayon a changé », que tout écrivain du rayon émet (cache C1).
    ShelfChangesModule,
    ShopShelfCacheModule,
    // La purge des réglages publics gardés par Workers Cache (2026-11-05).
    PublicSettingsEdgeCacheModule,
    // Contextes métier.
    AccountModule,
    // Les notes du commercial : staff seulement, sur `StaffDirectory` d'AccountModule.
    ClientNotesModule,
    // L'encaissement par carte (plan M2, lot P0.c2) : le bloc, global, dont
    // les blocs métier n'atteignent que le canal ; et son fil, qui lui relie
    // le compte des commandes et leur implémentation du canal retour.
    CardPaymentModule,
    CardPaymentFeedModule,
    PaymentEntityReadingsModule,
    PayLinkModule,
    PayLinkFeedModule,
    // Le virement reçu (lot D1) : global, la facturation n'en atteint que le canal.
    BankTransferModule,
    // Les mandats, les liens de paiement et leur webhook.
    PaymentsModule,
    AccountingModule,
    // La fidélité : le livre de points et les bons (plan points de fidélité).
    LoyaltyModule,
    OrdersModule,
    ProductionModule,
    ProductionFeedModule,
    // Le retrait d'une commande annulée, que le fournil tient pour le commerce.
    ProductionDeskFeedModule,
    // Le papier d'une version : le noyau du fournil le demande, le plan le tire.
    PlanVersionPaperFeedModule,
    HandoverModule,
    HandoverFeedModule,
    // Le départ incomplet décidé au comptoir (plan comptoir, 2026-11-03).
    CommerceCounterHandoverModule,
    CommerceHandoverAdjustmentModule,
    CommerceStopAdjustmentModule,
    // Le colisage, en ombre (plan `colisage/colisage.md`, K1).
    PackingModule,
    AccountFeatureLevelsModule,
    ParticularNoShowCountsModule,
    CompanyHasOrdersModule,
    CustomersExportModule,
    PackingFeedModule,
    ShelfDrawsFeedModule,
    ResupplyArrivalFeedModule,
    PackingDeliveryFeedModule,
    PackingCommerceFeedModule,
    AllergenChoicesModule,
    AllergenListFollowerModule,
    CitedAllergensFeedModule,
    VatRateUsageFeedModule,
    CitedProductExistenceFeedModule,
    OptionGroupHoldersFeedModule,
    SalesContextUsageFeedModule,
    OrderTimeLimitTargetsFeedModule,
    // Le bloc des e-mails : sa porte et le suivi des demandes
    // (plan `mail/plan-service-e-mails.md`, S1).
    MailModule,
    // La société qui vend et encaisse : le gel du titulaire, que la frappe
    // d'un mandat pose (`plan-legal-entities.md`, § 4.2).
    LegalEntitiesModule,
    // Les textes légaux et leurs versions, lus par leurs canaux.
    LegalTextsModule,
    // La facture, émise pour qui la demande (`le-bloc-invoicing.md`, § 1).
    InvoicingModule,
    // La Folie Shop, la seconde application : tout son bloc sous `/folie-shop`
    // (`folie-shop/le-catalogue.md`, § 2).
    FolieShopModule,
    // Folie Event, la billetterie : tout son bloc sous `/folie-event`
    // (`folie-event/plan-e1.md`).
    FolieEventModule,
    // Le plan de table, un système à part (`folie-event/plan-de-table.md`, § 9),
    // et ses deux fils : les applications qui en répondent, et leurs clients.
    SeatingModule,
    SeatingApplicationsModule,
    SeatingGuestsModule,
    JournalCompanyWallsModule,
    FolieEventPosterLibraryModule,
    FolieEventPriceHistoryModule,
    ShopCartModule,
    // La livraison : la flotte et le départ des tournées (lot 2 du plan de
    // tournée). Le fil relie les points de retrait du commerce à son port.
    DeliveryModule,
    DeliveryFeedModule,
    ProductionDeliveryFeedModule,
    DeliveryHandoverFeedModule,
    // La porte unique des versions de journée et son registre (plan version par journée, D8).
    DayVersionSourcesModule,
    DeliveryRoundPlacementsModule,
    DeliveryTransferCounterModule,
    DebtorMandateModule,
    LoyaltyVoucherModule,
    // Les cadeaux de commande : les offres, et ce que la commande leur demande.
    OrderGiftsWiringModule,
    // Ce qu'un cadeau aurait coûté, que la commande dit aux cadeaux.
    GiftValuesModule,
    PromotionFulfillmentTargetsModule,
    AccountOrderEngagementModule,
    // La commande et son bon de livraison (plan E1).
    DeliveryNotePlanningModule,
    OrderAdjustmentReadingsModule,
    IssuedMandatesModule,
    PricingAdminModule,
    PriceGridModule,
    // Les promotions (plan des promotions, L3) : l'agrégat et ses gestes, sans écran.
    PromotionsModule,
    PricingFollowJournalModule,
    SiteMandateRevocationModule,
    PublicPayerOpeningModule,
    AccountPaymentOpeningModule,
    CounterPayerOpeningModule,
    CounterAccountOrdersModule,
    CommitmentTimingModule,
    NegotiatedScopeModule,
    QuoteMercurialeModule,
    PeriodQuoteCommitmentModule,
    PayerCommitmentRequirementsModule,
    ExternalOrderNumberPolicyModule,
    SeparateInvoiceChoicePolicyModule,
    OrderPricingModule,
    // La façade de lecture du prix. Après Orders, dont elle emprunte la recette.
    PricerModule,
    // Paniers récurrents (abonnements) — murés par le seul client connecté.
    RecurringModule,
    RecurringFeedModule,
    // Les événements et leurs fiches de fonction — un bloc à part, transverse.
    EventsBlockModule,
    EventsFeedModule,
    EventsCommerceFeedModule,
    // Croissance (cross-domain) : journal d'événements, consommé par les émetteurs.
    GrowthModule,
    // Alertes de compte client : surveille un compte DÉJÀ client (produit inédit,
    // écart à sa propre moyenne). Après Orders : il écoute `order.placed`.
    AlertsModule,
    // Les avis au principal (plan-notifications-sous-comptes.md) — lot N1 : le tableau.
    SubAccountNoticesModule,
    // L'export des ventes (plan de l'export, E1) : il compose les lectures des propriétaires.
    ReportingModule,
    // Le récapitulatif des BL des restaurants maison (restaurants-maison.md).
    InHouseRecapsModule,
    // Les favoris de la boutique, par espace (commandes/boutique/les-favoris.md).
    ShopFavoritesModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    // **Le guard client, déclaré ICI et pas dans `AuthModule`.**
    //
    // Il met bout à bout deux choses qui n'appartiennent pas à la même couche :
    // la vérification du jeton (technique) et la résolution du principal
    // (`account/`). L'enregistrer dans `infra/auth` obligerait la couche
    // technique à importer un domaine — ce que la matrice des frontières
    // interdit, et pour une raison concrète : le jour où le socle staff ou le
    // PIM se posent ici, l'authentification n'a aucune raison de traîner la
    // plateforme marchande derrière elle.
    //
    // La racine de composition est le seul endroit qui a le droit de connaître
    // tout le monde. L'API reste protégée par défaut : c'est le LIEU de la
    // déclaration qui change, pas la règle.
    // Le bypass d'impersonation, déclaré ICI comme le guard qui l'utilise :
    // il dépend d'un port dont l'adaptateur vit dans `account/`, et seule la
    // racine a le droit de connaître les deux.
    DevImpersonation,
    { provide: APP_GUARD, useClass: AuthGuard },
    // La garde de la boutique (`FeatureAccessGuard`, clé `shop`) a été retirée
    // le 2026-10-09 avec la clé : la boutique est toujours ouverte à la commande.
  ],
})
export class AppModule implements NestModule {
  /**
   * Le `Cache-Control` par défaut de toute réponse, posé ICI et non dans
   * `main.ts` : le harnais e2e boote ce module sans recopier `main.ts`, et une
   * règle de sécurité que les e2e ne voient pas n'est pas éprouvée
   * (`documentation/caching-usage/aucune-reponse-personnelle-en-cache.md`).
   */
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(serverTiming, cacheControlByDefault).forRoutes("{*splat}");
  }
}
