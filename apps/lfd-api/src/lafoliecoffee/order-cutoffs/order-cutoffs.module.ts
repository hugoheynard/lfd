import { Module } from "@nestjs/common";

import { AccountModule } from "../account/account.module.js";
import { CatalogModule } from "../catalog/catalog.module.js";
import { PickupAddressesModule } from "../pickup-addresses/pickup-addresses.module.js";
import { GetOrderCutoffSettingsHandler } from "./application/get-order-cutoff-settings.handler.js";
import { ListFulfillmentDaysHandler } from "./application/list-fulfillment-days.handler.js";
import { KnownSameDaySelection } from "./application/known-same-day-selection.service.js";
import { SameDayArticles } from "./application/same-day-articles.service.js";
import { UpdateOrderCutoffSettingsHandler } from "./application/update-order-cutoff-settings.handler.js";
import { DefineGeneralOrderCutoffHandler } from "./application/define-general-order-cutoff.handler.js";
import { GetGeneralOrderCutoffHandler } from "./application/get-general-order-cutoff.handler.js";
import { GeneralOrderCutoffRepository } from "./domain/general-order-cutoff.repository.js";
import { OrderCutoffSettingsRepository } from "./domain/order-cutoff-settings.repository.js";
import { OrderCutoffsInForceModule } from "./order-cutoffs-in-force.module.js";
import { AdminOrderCutoffSettingsController } from "./http/admin-order-cutoff-settings.controller.js";
import { AdminOrderCutoffsController } from "./http/admin-order-cutoffs.controller.js";
import { FulfillmentDaysController } from "./http/fulfillment-days.controller.js";
import { MyFulfillmentDaysController } from "./http/my-fulfillment-days.controller.js";
import { PrismaGeneralOrderCutoffRepository } from "./infrastructure/prisma-general-order-cutoff.repository.js";
import { PrismaOrderCutoffSettingsRepository } from "./infrastructure/prisma-order-cutoff-settings.repository.js";
import { ShelfTodaySites } from "./domain/shelf-today-sites.js";
import { OrderShelfTodaySites } from "../orders/application/services/order-shelf-today-sites.js";
import { SiteDaySettingsReader } from "../orders/domain/ports/site-day-settings.reader.js";
import { PrismaSiteDaySettingsReader } from "../orders/infrastructure/prisma-site-day-settings.reader.js";
import { ResupplyModule } from "../resupply/resupply.module.js";
import { OrderWaiversModule } from "../order-waivers/order-waivers.module.js";
import { OrderDeadline } from "./application/deadline/order-deadline.js";
import { JudgingOrderDeadline } from "./application/deadline/judging-order-deadline.service.js";
import { ItemOrderLimitsReader } from "./domain/deadline/ports/deadline-sources.js";
import { CatalogItemOrderLimitsReader } from "./infrastructure/deadline/catalog-item-order-limits.reader.js";

/**
 * **Heures limites de commande** — jusqu'à quand on commande pour un
 * acheminement donné. Une seule règle, la générale, depuis le 2026-10-21
 * (`limites-de-commande/schema-des-reglages.md` §4, point 4).
 *
 * Exporte `OrderCutoffsInForce` (lot O3, 2026-10-14) : les règles telles
 * que l'interrupteur de l'heure limite générale les laisse s'appliquer. C'est
 * lui que la passation, la relance et le fournil lisent ; `StoredOrderCutoffReader`
 * reste la lecture de l'écran, qui montre une règle même endormie. `AccountModule`
 * pour le seul `StaffDirectory` (l'auteur figé de la bascule).
 */
@Module({
  // Les points de retrait pour `GET /fulfillment-days` : la journée se calcule
  // par point, et c'est ce module-ci qui possède les règles qui la décident.
  // Le catalogue, pour les jours d'une opération datée (`SaleOperations`).
  // Le reste de la vitrine, pour proposer aujourd'hui sur stock (plan du jour
  // J, lot L4) : `ShelfTodaySites` est déclaré ici et implémenté par les
  // commandes, comme `ShelfDrawsReader` l'est pour le réassort.
  imports: [
    PickupAddressesModule,
    CatalogModule,
    AccountModule,
    OrderCutoffsInForceModule,
    ResupplyModule,
    // La dérogation ouverte et le prix d'un retard, pour le verdict.
    OrderWaiversModule,
  ],
  controllers: [
    AdminOrderCutoffsController,
    AdminOrderCutoffSettingsController,
    FulfillmentDaysController,
    MyFulfillmentDaysController,
  ],
  providers: [
    ListFulfillmentDaysHandler,
    { provide: ShelfTodaySites, useClass: OrderShelfTodaySites },
    { provide: SiteDaySettingsReader, useClass: PrismaSiteDaySettingsReader },
    GetGeneralOrderCutoffHandler,
    DefineGeneralOrderCutoffHandler,
    { provide: GeneralOrderCutoffRepository, useClass: PrismaGeneralOrderCutoffRepository },
    { provide: OrderCutoffSettingsRepository, useClass: PrismaOrderCutoffSettingsRepository },
    GetOrderCutoffSettingsHandler,
    UpdateOrderCutoffSettingsHandler,
    KnownSameDaySelection,
    // La sélection du jour même : la passation et la vitrine la lisent aussi.
    SameDayArticles,
    // Le verdict de l'heure limite : ici, et pas dans `OrderCutoffsInForceModule`,
    // que le catalogue importe — y lire le catalogue fermerait un cycle.
    { provide: ItemOrderLimitsReader, useClass: CatalogItemOrderLimitsReader },
    { provide: OrderDeadline, useClass: JudgingOrderDeadline },
  ],
  // Les règles en vigueur vivent dans leur module (cf. `OrderCutoffsInForceModule`) ;
  // réexportées pour que les lecteurs d'avant n'aient rien à changer.
  exports: [OrderCutoffsInForceModule, OrderDeadline, SameDayArticles],
})
export class OrderCutoffsModule {}
