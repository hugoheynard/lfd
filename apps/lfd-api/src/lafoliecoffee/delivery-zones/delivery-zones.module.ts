import { Module } from "@nestjs/common";

import { AccountModule } from "../account/account.module.js";
import { CreateDeliveryZoneHandler } from "./application/create-delivery-zone.handler.js";
import { RemoveDeliveryZoneHandler } from "./application/remove-delivery-zone.handler.js";
import { UpdateDeliveryZoneHandler } from "./application/update-delivery-zone.handler.js";
import { ListDeliveryZonesHandler } from "./application/list-delivery-zones.handler.js";
import { ListUncoveredPostalCodesHandler } from "./application/list-uncovered-postal-codes.handler.js";
import { DeliveryZoneOfPostalCodeReader } from "../orders/domain/ports/delivery-zone-of-postal-code.reader.js";
import { DeliveryZoneOfPostalCodeResolver } from "./application/delivery-zone-of-postal-code.resolver.js";
import { DeliveryZoneRepository } from "./domain/delivery-zone.repository.js";
import { DeliveryZoneLock } from "./domain/ports/delivery-zone-lock.js";
import { PrismaDeliveryZoneLock } from "./infrastructure/prisma-delivery-zone-lock.js";
import { PrismaDeliveryZoneRepository } from "./infrastructure/prisma-delivery-zone.repository.js";
import { AdminDeliveryZonesController } from "./http/admin-delivery-zones.controller.js";
import { AdminDeliveryPricingController } from "./http/admin-delivery-pricing.controller.js";
import { GetDeliveryPricingHandler } from "./application/get-delivery-pricing.handler.js";
import { UpdateDeliveryPricingHandler } from "./application/update-delivery-pricing.handler.js";
import { DeliveryPricingReader } from "./domain/ports/delivery-pricing.reader.js";
import { DeliveryPricingRepository } from "./domain/ports/delivery-pricing.repository.js";
import { PrismaDeliveryPricingReader } from "./infrastructure/prisma-delivery-pricing.reader.js";
import { PrismaDeliveryPricingRepository } from "./infrastructure/prisma-delivery-pricing.repository.js";
import { DeliveryZoneFeeReader } from "../orders/domain/ports/delivery-zone-fee.reader.js";
import { DeliveryZoneFeeResolver } from "./application/delivery-zone-fee.resolver.js";
import { ListAdminDeliveryZonesHandler } from "./application/list-admin-delivery-zones.handler.js";
import { DeliveryZoneTermsReader } from "./domain/ports/delivery-zone-terms.reader.js";
import { PrismaDeliveryZoneTermsReader } from "./infrastructure/prisma-delivery-zone-terms.reader.js";
import { DeliveryZonesController } from "./http/delivery-zones.controller.js";
import { AdminDeliveryZoneWindowsController } from "./http/admin-delivery-zone-windows.controller.js";
import { GetDeliveryDayWindowsHandler } from "./application/get-delivery-day-windows.handler.js";
import { GetDeliveryZoneWindowsHandler } from "./application/get-delivery-zone-windows.handler.js";
import { SaveDeliveryZoneWindowsHandler } from "./application/save-delivery-zone-windows.handler.js";
import { DeliveryZoneScheduleRepository } from "./domain/ports/delivery-zone-schedule.repository.js";
import { DeliveryZoneWindowsReader } from "./domain/ports/delivery-zone-windows.reader.js";
import { PrismaDeliveryZoneScheduleRepository } from "./infrastructure/prisma-delivery-zone-schedule.repository.js";
import { PrismaDeliveryZoneWindowsReader } from "./infrastructure/prisma-delivery-zone-windows.reader.js";
import { ZoneWindowsReader } from "../orders/domain/ports/zone-windows.reader.js";
import { PrismaZoneWindowsReader } from "./infrastructure/prisma-zone-windows.reader.js";
import { ListPostalCodeWindowSourcesHandler } from "./application/list-postal-code-window-sources.handler.js";
import { DeliveryZoneWindowSourcesReader } from "./domain/ports/delivery-zone-window-sources.reader.js";
import { PrismaDeliveryZoneWindowSourcesReader } from "./infrastructure/prisma-delivery-zone-window-sources.reader.js";

/**
 * **Zones de livraison** (globales) — code postal → frais de livraison. Exporte
 * `DeliveryZoneRepository` : le contexte `orders` en a besoin pour calculer le
 * frais d'une commande livrée vers une zone, et `DeliveryZoneOfPostalCodeReader`,
 * la zone d'un code postal pour le fait d'acheminement des promotions, et
 * `DeliveryZoneFeeReader`, la zone et le frais résolu d'une audience (0b), et
 * `ZoneWindowsReader`, les fenêtres qu'une zone impose un jour donné. Importe `AccountModule` pour le
 * port des codes postaux de livraison (comptes non couverts, 2026-10-20) et
 * pour `StaffDirectory`, l'auteur figé du réglage global par audience (0a).
 */
@Module({
  imports: [AccountModule],
  controllers: [
    DeliveryZonesController,
    AdminDeliveryZonesController,
    AdminDeliveryPricingController,
    AdminDeliveryZoneWindowsController,
  ],
  providers: [
    { provide: DeliveryZoneRepository, useClass: PrismaDeliveryZoneRepository },
    { provide: DeliveryZoneLock, useClass: PrismaDeliveryZoneLock },
    { provide: DeliveryZoneOfPostalCodeReader, useClass: DeliveryZoneOfPostalCodeResolver },
    ListDeliveryZonesHandler,
    ListUncoveredPostalCodesHandler,
    CreateDeliveryZoneHandler,
    UpdateDeliveryZoneHandler,
    RemoveDeliveryZoneHandler,
    { provide: DeliveryPricingReader, useClass: PrismaDeliveryPricingReader },
    { provide: DeliveryPricingRepository, useClass: PrismaDeliveryPricingRepository },
    GetDeliveryPricingHandler,
    UpdateDeliveryPricingHandler,
    { provide: DeliveryZoneTermsReader, useClass: PrismaDeliveryZoneTermsReader },
    { provide: DeliveryZoneFeeReader, useClass: DeliveryZoneFeeResolver },
    ListAdminDeliveryZonesHandler,
    { provide: DeliveryZoneScheduleRepository, useClass: PrismaDeliveryZoneScheduleRepository },
    { provide: DeliveryZoneWindowsReader, useClass: PrismaDeliveryZoneWindowsReader },
    GetDeliveryZoneWindowsHandler,
    GetDeliveryDayWindowsHandler,
    SaveDeliveryZoneWindowsHandler,
    { provide: ZoneWindowsReader, useClass: PrismaZoneWindowsReader },
    { provide: DeliveryZoneWindowSourcesReader, useClass: PrismaDeliveryZoneWindowSourcesReader },
    ListPostalCodeWindowSourcesHandler,
  ],
  exports: [
    DeliveryZoneRepository,
    DeliveryZoneOfPostalCodeReader,
    DeliveryZoneFeeReader,
    ZoneWindowsReader,
  ],
})
export class DeliveryZonesModule {}
