import { Module } from "@nestjs/common";

import { DayResuppliesReader } from "../../production/channels/commerce/index.js";

import { AccountModule } from "../account/account.module.js";
import { CatalogModule } from "../catalog/catalog.module.js";
import { OrderCutoffsInForceModule } from "../order-cutoffs/order-cutoffs-in-force.module.js";
import { AddSiteResupplyLineHandler } from "./application/add-site-resupply-line.handler.js";
import { CancelSiteResupplyHandler } from "./application/cancel-site-resupply.handler.js";
import { DeclareStockAlertHandler } from "./application/declare-stock-alert.handler.js";
import { LiftStockAlertHandler } from "./application/lift-stock-alert.handler.js";
import { ListLiveStockAlertsHandler } from "./application/list-live-stock-alerts.handler.js";
import { ListSiteStockAlertsHandler } from "./application/list-site-stock-alerts.handler.js";
import { CorrectReceivedResupplyLineHandler } from "./application/correct-received-resupply-line.handler.js";
import { CorrectUnorderedReceiptLineHandler } from "./application/correct-unordered-receipt-line.handler.js";
import { CorrectSiteResupplyLineHandler } from "./application/correct-site-resupply-line.handler.js";
import { GetDayStockOverviewHandler } from "./application/get-day-stock-overview.handler.js";
import { GetResupplyProductionDayHandler } from "./application/get-resupply-production-day.handler.js";
import { GetResupplyReceiptHandler } from "./application/get-resupply-receipt.handler.js";
import { ListResuppliesToProduceHandler } from "./application/list-resupplies-to-produce.handler.js";
import { ListResupplyArticlesHandler } from "./application/list-resupply-articles.handler.js";
import { ListSiteResuppliesHandler } from "./application/list-site-resupplies.handler.js";
import { MarkArrivedOnTransferReceived } from "./application/mark-arrived-on-transfer-received.handler.js";
import { MarkResupplyMountedHandler } from "./application/mark-resupply-mounted.handler.js";
import { RecordLaunchOnResupplyLaunched } from "./application/record-launch-on-resupply-launched.handler.js";
import { RecordDepartureOnTransferDeparted } from "./application/record-departure-on-transfer-departed.handler.js";
import { ResupplyArrivedBell } from "./application/resupply-arrived-bell.js";
import { ProductionDayResupplies } from "./infrastructure/production-day-resupplies.js";
import { ProductionRangeResupplies } from "./infrastructure/production-range-resupplies.js";
import { ResupplyPlanGate } from "./application/resupply-plan-gate.js";
import { ReceiveUnorderedReceiptLineHandler } from "./application/receive-unordered-receipt-line.handler.js";
import { ReceiveSiteResupplyHandler } from "./application/receive-site-resupply.handler.js";
import { ResupplyReceiving } from "./application/resupply-receiving.js";
import { SendBakehouseResupplyHandler } from "./application/send-bakehouse-resupply.handler.js";
import { CreateBakehouseResupplyDraftHandler } from "./application/create-bakehouse-resupply-draft.handler.js";
import { SaveBakehouseResupplyDraftHandler } from "./application/save-bakehouse-resupply-draft.handler.js";
import { DiscardBakehouseResupplyDraftHandler } from "./application/discard-bakehouse-resupply-draft.handler.js";
import { SendBakehouseResupplyDraftHandler } from "./application/send-bakehouse-resupply-draft.handler.js";
import { ListBakehouseResupplyDraftsHandler } from "./application/list-bakehouse-resupply-drafts.handler.js";
import { BakehouseResupplyDraftRepository } from "./domain/bakehouse-resupply-draft.repository.js";
import { BakehouseResupplyDraftReader } from "./domain/bakehouse-resupply-draft.reader.js";
import { PrismaBakehouseResupplyDraftRepository } from "./infrastructure/prisma-bakehouse-resupply-draft.repository.js";
import { PrismaBakehouseResupplyDraftReader } from "./infrastructure/prisma-bakehouse-resupply-draft.reader.js";
import { CreateResupplyTemplateHandler } from "./application/create-resupply-template.handler.js";
import { ApplyResupplyTemplateHandler } from "./application/apply-resupply-template.handler.js";
import { AdjustResupplyTemplateHandler } from "./application/adjust-resupply-template.handler.js";
import { ArchiveResupplyTemplateHandler } from "./application/archive-resupply-template.handler.js";
import { ListResupplyTemplatesHandler } from "./application/list-resupply-templates.handler.js";
import { ResupplyTemplateRepository } from "./domain/resupply-template.repository.js";
import { ResupplyTemplateReader } from "./domain/resupply-template.reader.js";
import { PrismaResupplyTemplateRepository } from "./infrastructure/prisma-resupply-template.repository.js";
import { PrismaResupplyTemplateReader } from "./infrastructure/prisma-resupply-template.reader.js";
import { AdminResupplyTemplatesController } from "./http/admin-resupply-templates.controller.js";
import { SendReserveToShopHandler } from "./application/send-reserve-to-shop.handler.js";
import { AdminReserveShopReleasesController } from "./http/admin-reserve-shop-releases.controller.js";
import { SendSiteResupplyHandler } from "./application/send-site-resupply.handler.js";
import { WithdrawUnorderedReceiptLineHandler } from "./application/withdraw-unordered-receipt-line.handler.js";
import { WithdrawSiteResupplyLineHandler } from "./application/withdraw-site-resupply-line.handler.js";
import { DayStockReader } from "./domain/day-stock.reader.js";
import { ResupplyCatalogue } from "./domain/resupply-catalogue.js";
import { ResupplyCutoff } from "./domain/resupply-cutoff.js";
import { ResupplyReceptions } from "./domain/resupply-receptions.js";
import { ResupplyReceiptReader } from "./domain/resupply-receipt.reader.js";
import { ResupplyReceiptRepository } from "./domain/resupply-receipt.repository.js";
import { ResupplySiteLabels } from "./domain/resupply-site-labels.js";
import { ResupplySites } from "./domain/resupply-sites.js";
import { SiteResupplyReader } from "./domain/site-resupply.reader.js";
import { ResupplyUsedNames } from "./domain/resupply-used-names.js";
import { PrismaResupplyUsedNames } from "./infrastructure/prisma-resupply-used-names.js";
import { NameSiteResupplyHandler } from "./application/name-site-resupply.handler.js";
import { ListResupplyUsedNamesHandler } from "./application/list-resupply-used-names.handler.js";
import { SiteResupplyRepository } from "./domain/site-resupply.repository.js";
import { SiteResupplyPlanKeyReader } from "./domain/site-resupply-plan-key.reader.js";
import { StockAlertReader } from "./domain/stock-alert.reader.js";
import { StockAlertRepository } from "./domain/stock-alert.repository.js";
import { TransferServedSites } from "./domain/transfer-served-sites.js";
import { AdminBakehouseResuppliesController } from "./http/admin-bakehouse-resupplies.controller.js";
import { AdminLiveStockAlertsController } from "./http/admin-live-stock-alerts.controller.js";
import { AdminSiteStockAlertsController } from "./http/admin-site-stock-alerts.controller.js";
import { AdminResuppliesToProduceController } from "./http/admin-resupplies-to-produce.controller.js";
import { AdminResupplyReceiptsController } from "./http/admin-resupply-receipts.controller.js";
import { AdminSiteResuppliesController } from "./http/admin-site-resupplies.controller.js";
import { AdminSupervisionStockController } from "./http/admin-supervision-stock.controller.js";
import { PrismaDayStockReader } from "./infrastructure/prisma-day-stock.reader.js";
import { CatalogResupplyCatalogue } from "./infrastructure/catalog-resupply-catalogue.js";
import { SettingsResupplyCutoff } from "./infrastructure/settings-resupply-cutoff.js";
import { PrismaResupplyReceptions } from "./infrastructure/prisma-resupply-receptions.js";
import { PrismaResupplySiteLabels } from "./infrastructure/prisma-resupply-site-labels.js";
import { PrismaResupplyReceiptReader } from "./infrastructure/prisma-resupply-receipt.reader.js";
import { PrismaResupplyReceiptRepository } from "./infrastructure/prisma-resupply-receipt.repository.js";
import { PrismaResupplySites } from "./infrastructure/prisma-resupply-sites.js";
import { PrismaSiteResupplyReader } from "./infrastructure/prisma-site-resupply.reader.js";
import { PrismaSiteResupplyRepository } from "./infrastructure/prisma-site-resupply.repository.js";
import { PrismaSiteResupplyPlanKeyReader } from "./infrastructure/prisma-site-resupply-plan-key.reader.js";
import { PrismaStockAlertReader } from "./infrastructure/prisma-stock-alert.reader.js";
import { PrismaStockAlertRepository } from "./infrastructure/prisma-stock-alert.repository.js";
import { PrismaPlacedResupplyArrivals } from "./infrastructure/prisma-placed-resupply-arrivals.js";
import { PlacedResupplyArrivals } from "./domain/placed-resupply-arrivals.reader.js";
import { PrismaTransferServedSites } from "./infrastructure/prisma-transfer-served-sites.js";
import { PrismaShelfStockLock } from "./infrastructure/prisma-shelf-stock-lock.js";
import { ShelfStockLock } from "./domain/shelf-stock-lock.js";
import { DayShelfStock } from "./application/day-shelf-stock.js";
import { ReceivedStockLowering } from "./application/received-stock-lowering.js";
import { ResupplyArrival } from "./application/resupply-arrival.js";
import { GetCounterSettingsHandler } from "./application/get-counter-settings.handler.js";
import { SetCounterSettingsHandler } from "./application/set-counter-settings.handler.js";
import { CounterSites } from "./domain/counter-sites.js";
import { CounterStockSettingsReader } from "./domain/counter-stock-settings.reader.js";
import { CounterStockSettingsWriter } from "./domain/counter-stock-settings.writer.js";
import { CounterImmediateWithoutStock } from "./domain/counter-immediate-without-stock.js";
import { CounterStockTracking } from "./domain/counter-stock-tracking.js";
import { AdminCounterSettingsController } from "./http/admin-counter-settings.controller.js";
import { GetResupplySwitchHandler } from "./application/get-resupply-switch.handler.js";
import { SetResupplySwitchHandler } from "./application/set-resupply-switch.handler.js";
import { ResupplySwitchReader } from "./domain/resupply-switch.reader.js";
import { ResupplySwitchWriter } from "./domain/resupply-switch.writer.js";
import { AdminResupplySwitchController } from "./http/admin-resupply-switch.controller.js";
import { ResupplyEnabledGuard } from "./http/resupply-enabled.guard.js";
import { PrismaResupplySwitchReader } from "./infrastructure/prisma-resupply-switch.reader.js";
import { PrismaResupplySwitchWriter } from "./infrastructure/prisma-resupply-switch.writer.js";
import { PrismaCounterSites } from "./infrastructure/prisma-counter-sites.js";
import { PrismaCounterStockSettingsReader } from "./infrastructure/prisma-counter-stock-settings.reader.js";
import { PrismaCounterStockSettingsWriter } from "./infrastructure/prisma-counter-stock-settings.writer.js";
import { PrismaCounterImmediateWithoutStock } from "./infrastructure/prisma-counter-immediate-without-stock.js";
import { PrismaCounterStockTracking } from "./infrastructure/prisma-counter-stock-tracking.js";

/**
 * **Le réapprovisionnement d'un site** (modèle B de
 * `documentation/reassort-boutiques/README.md`, Hugo
 * 2026-10-21) — la RÉCEPTION (ce que la vitrine a reçu, lot J1 du plan du
 * jour même ; un reçu par réassort depuis la réception en un geste, R2) et,
 * depuis le 2026-10-21 (R1), la DEMANDE au fournil
 * (`SiteResupply`), que le fournil lit en lecture — sa demande en cours
 * enregistrée (la demande en cours, R1c), et celle que le fournil envoie à
 * part (l'envoi du fournil, R1d) ; et les alertes de stock du comptoir
 * (`StockAlert`, R1b). Aucune dépendance au
 * modèle `Order` lu ici (cf. le stock du jour décompté, L2 plus bas).
 *
 * `CatalogModule` pour le catalogue publié ; `AccountModule` pour le seul
 * `StaffDirectory` (l'auteur figé du geste) ; `OrderCutoffsInForceModule`
 * pour l'heure du réassort (R3a).
 *
 * Depuis le 2026-10-21 (R3a), l'envoi et l'annulation « pour demain »
 * passent par le guichet d'admission du plan (`ResupplyPlanGate`, ports du
 * fournil reliés par `ProductionDeskFeedModule`), et le module publie
 * `ProductionDayResupplies`, que `ProductionFeedModule` relie au port
 * `DayResuppliesReader` du fournil.
 *
 * Depuis le 2026-10-22 (R3e), le réassort ARRIVÉ : « Monté » au fournil,
 * ou la réception du transfert qui le porte (`MarkArrivedOnTransferReceived`,
 * abonné durable du fait `delivery.transfer_received`) ; la cloche sonne au
 * comptoir (`ResupplyArrivedBell`).
 *
 * Depuis le 2026-10-22 (S1), l'onglet Stock de la Supervision
 * (`GetDayStockOverview`, sous `b2b_supervision`), en lecture seule.
 *
 * Depuis le plan du jour J (L2, 2026-11-02), le stock est DÉCOMPTÉ : les
 * prélèvements des commandes sur stock (`ShelfDrawsReader`, déclaré ici,
 * implémenté par `orders` qui possède les lignes, relié par
 * `appBootstrap/wiring/lafoliecoffee/shelf-draws-feed.module.ts` depuis le 2026-11-03) et le
 * verrou du stock (`ShelfStockLock`). Le module ne lit toujours aucune table
 * des commandes lui-même.
 */
@Module({
  imports: [CatalogModule, AccountModule, OrderCutoffsInForceModule],
  controllers: [
    AdminResupplyReceiptsController,
    AdminSiteResuppliesController,
    AdminResuppliesToProduceController,
    AdminSiteStockAlertsController,
    AdminLiveStockAlertsController,
    AdminBakehouseResuppliesController,
    AdminSupervisionStockController,
    AdminReserveShopReleasesController,
    AdminResupplyTemplatesController,
    AdminCounterSettingsController,
    AdminResupplySwitchController,
  ],
  providers: [
    { provide: ResupplyReceiptRepository, useClass: PrismaResupplyReceiptRepository },
    { provide: ResupplyReceiptReader, useClass: PrismaResupplyReceiptReader },
    { provide: ResupplyReceptions, useClass: PrismaResupplyReceptions },
    { provide: ResupplyCatalogue, useClass: CatalogResupplyCatalogue },
    { provide: ResupplySites, useClass: PrismaResupplySites },
    { provide: SiteResupplyRepository, useClass: PrismaSiteResupplyRepository },
    { provide: SiteResupplyPlanKeyReader, useClass: PrismaSiteResupplyPlanKeyReader },
    { provide: SiteResupplyReader, useClass: PrismaSiteResupplyReader },
    { provide: ResupplyUsedNames, useClass: PrismaResupplyUsedNames },
    { provide: ResupplyCutoff, useClass: SettingsResupplyCutoff },
    { provide: ResupplySiteLabels, useClass: PrismaResupplySiteLabels },
    { provide: TransferServedSites, useClass: PrismaTransferServedSites },
    // L'heure des réassorts que le transfert tient (H2 de l'heure du réassort).
    { provide: PlacedResupplyArrivals, useClass: PrismaPlacedResupplyArrivals },
    { provide: StockAlertRepository, useClass: PrismaStockAlertRepository },
    { provide: StockAlertReader, useClass: PrismaStockAlertReader },
    { provide: DayStockReader, useClass: PrismaDayStockReader },
    { provide: ShelfStockLock, useClass: PrismaShelfStockLock },
    DayShelfStock,
    ReceivedStockLowering,
    ReceiveUnorderedReceiptLineHandler,
    CorrectUnorderedReceiptLineHandler,
    WithdrawUnorderedReceiptLineHandler,
    ReceiveSiteResupplyHandler,
    ResupplyReceiving,
    CorrectReceivedResupplyLineHandler,
    GetResupplyProductionDayHandler,
    GetResupplyReceiptHandler,
    GetDayStockOverviewHandler,
    ListResupplyArticlesHandler,
    SendBakehouseResupplyHandler,
    // Les brouillons du fournil (reassort-boutiques/commander.md, 2026-10-28).
    { provide: BakehouseResupplyDraftRepository, useClass: PrismaBakehouseResupplyDraftRepository },
    { provide: BakehouseResupplyDraftReader, useClass: PrismaBakehouseResupplyDraftReader },
    { provide: ResupplyTemplateRepository, useClass: PrismaResupplyTemplateRepository },
    { provide: ResupplyTemplateReader, useClass: PrismaResupplyTemplateReader },
    CreateBakehouseResupplyDraftHandler,
    SaveBakehouseResupplyDraftHandler,
    DiscardBakehouseResupplyDraftHandler,
    SendBakehouseResupplyDraftHandler,
    ListBakehouseResupplyDraftsHandler,
    CreateResupplyTemplateHandler,
    AdjustResupplyTemplateHandler,
    ApplyResupplyTemplateHandler,
    ArchiveResupplyTemplateHandler,
    ListResupplyTemplatesHandler,
    // « Envoyer en boutique » depuis la réserve du colisage (A1.4).
    SendReserveToShopHandler,
    CancelSiteResupplyHandler,
    AddSiteResupplyLineHandler,
    CorrectSiteResupplyLineHandler,
    WithdrawSiteResupplyLineHandler,
    SendSiteResupplyHandler,
    NameSiteResupplyHandler,
    ListResupplyUsedNamesHandler,
    ListSiteResuppliesHandler,
    ListResuppliesToProduceHandler,
    DeclareStockAlertHandler,
    LiftStockAlertHandler,
    ListSiteStockAlertsHandler,
    ListLiveStockAlertsHandler,
    MarkResupplyMountedHandler,
    MarkArrivedOnTransferReceived,
    ResupplyArrivedBell,
    ResupplyArrival,
    // L'affichage « Lancé par X à HH:MM » (R4a), abonné durable du fait du fournil.
    RecordLaunchOnResupplyLaunched,
    // « Parti » (R4d) : le départ du transfert qui porte le réassort, un affichage.
    RecordDepartureOnTransferDeparted,
    ResupplyPlanGate,
    ProductionDayResupplies,
    // Le compte à rebours des commandes y lit les réassorts du jour, par le
    // port que le fournil déclare (plan de l'heure du réassort, H3c).
    { provide: DayResuppliesReader, useExisting: ProductionDayResupplies },
    ProductionRangeResupplies,
    // Réglages › Comptoir : le suivi du stock, point par point (2026-11-19).
    { provide: CounterStockTracking, useClass: PrismaCounterStockTracking },
    { provide: CounterImmediateWithoutStock, useClass: PrismaCounterImmediateWithoutStock },
    { provide: CounterStockSettingsReader, useClass: PrismaCounterStockSettingsReader },
    { provide: CounterStockSettingsWriter, useClass: PrismaCounterStockSettingsWriter },
    { provide: CounterSites, useClass: PrismaCounterSites },
    GetCounterSettingsHandler,
    SetCounterSettingsHandler,
    // L'interrupteur du réassort, global, éteint par défaut (2026-11-28).
    { provide: ResupplySwitchReader, useClass: PrismaResupplySwitchReader },
    { provide: ResupplySwitchWriter, useClass: PrismaResupplySwitchWriter },
    ResupplyEnabledGuard,
    GetResupplySwitchHandler,
    SetResupplySwitchHandler,
  ],
  // Le reste du jour et son verrou, que la passation sur stock lit (plan du
  // jour J, lot L4) — même bloc `b2b`, sans frontière franchie.
  exports: [
    PlacedResupplyArrivals,
    DayResuppliesReader,
    ProductionDayResupplies,
    ProductionRangeResupplies,
    DayShelfStock,
    ShelfStockLock,
    CounterImmediateWithoutStock,
  ],
})
export class ResupplyModule {}
