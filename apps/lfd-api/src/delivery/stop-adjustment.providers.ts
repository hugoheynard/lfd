import type { Provider } from "@nestjs/common";

import { AfterTheFactBringBack } from "./application/after-the-fact-bring-back.js";
import { ListingOpenStops } from "./application/listing-open-stops.js";
import { ResolvingStopAdjustmentDesk } from "./application/resolving-stop-adjustment.desk.js";
import { OpenStopRowsReader } from "./domain/ports/open-stop-rows.reader.js";
import { StopRoundLocator } from "./domain/ports/stop-round.locator.js";
import { PrismaOpenStopRowsReader } from "./infrastructure/prisma-open-stop-rows.reader.js";
import { PrismaStopRoundLocator } from "./infrastructure/prisma-stop-round.locator.js";

/**
 * **Les rattrapages de la comptabilité, côté livraison**
 * (`documentation/comptabilite/facturation/plan-pointage-avant-facture.md`,
 * § 19) : « Constater l'arrêt » et la liste des arrêts restés ouverts.
 * Aucune route ici — la comptabilité porte le droit, le motif, l'intention et
 * la cloche, et atteint ces deux réponses par le canal du commerce
 * (`appBootstrap/commerce-stop-adjustment.module.ts`).
 *
 * `DeclaredHandoverAttestor` vient du fil du retrait
 * (`appBootstrap/delivery-handover-feed.module.ts`) ; `DeliveryOrderStatesReader`
 * et `DeliveryOrdersReader` du fil du commerce (`appBootstrap/delivery-feed.module.ts`) ;
 * `StopDecisionRepository` de `doorstep.providers.ts`.
 */
export const STOP_ADJUSTMENT_PROVIDERS: readonly Provider[] = [
  ResolvingStopAdjustmentDesk,
  AfterTheFactBringBack,
  ListingOpenStops,
  { provide: StopRoundLocator, useClass: PrismaStopRoundLocator },
  { provide: OpenStopRowsReader, useClass: PrismaOpenStopRowsReader },
];
