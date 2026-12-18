import type { Provider } from "@nestjs/common";

import { AfterTheFactBringBack } from "./application/after-the-fact-bring-back.js";
import { ListingOpenStops } from "./application/listing-open-stops.js";
import { ObservedOrderLeftOnRoundBell } from "./application/observed-order-left-on-round-bell.js";
import { ObservedStopRemoval } from "./application/observed-stop-removal.js";
import { ObservingOrderRoundDesk } from "./application/observing-order-round.desk.js";
import { ResolvingStopAdjustmentDesk } from "./application/resolving-stop-adjustment.desk.js";
import { OpenStopRowsReader } from "./domain/ports/open-stop-rows.reader.js";
import { OrderStopLocator } from "./domain/ports/order-stop.locator.js";
import { StopRoundLocator } from "./domain/ports/stop-round.locator.js";
import { PrismaOpenStopRowsReader } from "./infrastructure/prisma-open-stop-rows.reader.js";
import { PrismaOrderStopLocator } from "./infrastructure/prisma-order-stop.locator.js";
import { PrismaStopRoundLocator } from "./infrastructure/prisma-stop-round.locator.js";

/**
 * **Les rattrapages de la comptabilité, côté livraison**
 * (`documentation/comptabilite/facturation/le-pointage-et-les-rattrapages.md`) : « Constater l'arrêt », la liste des arrêts restés ouverts,
 * et le guichet des constats (`ObservedOrderRoundDesk`) qui range la tournée d'une commande constatée.
 * Aucune route ici — la comptabilité porte le droit, le motif, l'intention et
 * la cloche, et atteint ces deux réponses par le canal du commerce
 * (`appBootstrap/wiring/delivery/commerce-stop-adjustment.module.ts`).
 *
 * `DeclaredHandoverAttestor` vient du fil du retrait
 * (`appBootstrap/wiring/delivery/delivery-handover-feed.module.ts`) ; `DeliveryOrderStatesReader`
 * et `DeliveryOrdersReader` du fil du commerce (`appBootstrap/wiring/delivery/delivery-feed.module.ts`) ;
 * `StopDecisionRepository` de `doorstep.providers.ts`.
 */
export const STOP_ADJUSTMENT_PROVIDERS: readonly Provider[] = [
  ResolvingStopAdjustmentDesk,
  AfterTheFactBringBack,
  ListingOpenStops,
  ObservingOrderRoundDesk,
  ObservedStopRemoval,
  ObservedOrderLeftOnRoundBell,
  { provide: OrderStopLocator, useClass: PrismaOrderStopLocator },
  { provide: StopRoundLocator, useClass: PrismaStopRoundLocator },
  { provide: OpenStopRowsReader, useClass: PrismaOpenStopRowsReader },
];
