import { Global, Module } from "@nestjs/common";

import { ListingOpenStops } from "../../../delivery/application/listing-open-stops.js";
import { ObservingOrderRoundDesk } from "../../../delivery/application/observing-order-round.desk.js";
import { ResolvingStopAdjustmentDesk } from "../../../delivery/application/resolving-stop-adjustment.desk.js";
import {
  ObservedOrderRoundDesk,
  OpenStopOrdersReader,
  OpenStopsReader,
  OrderLiveStopReader,
  StopAdjustmentDesk,
} from "../../../delivery/channels/commerce/index.js";
import { DeliveryModule } from "../../../delivery/delivery.module.js";
import { PrismaOpenStopOrdersReader } from "../../../delivery/infrastructure/prisma-open-stop-orders.reader.js";
import { PrismaOrderLiveStopReader } from "../../../delivery/infrastructure/prisma-order-live-stop.reader.js";

/**
 * **Le rattrapage d'un arrêt resté ouvert, relié**
 * (`documentation/comptabilite/facturation/le-pointage-et-les-rattrapages.md`) : la livraison déclare ET implémente `StopAdjustmentDesk`,
 * `OpenStopsReader` et `OpenStopOrdersReader`, la comptabilité les appelle —
 * le guichet dans l'unité de travail de sa trace. `OrderLiveStopReader`, de
 * même forme, sert l'annulation constatée (§§ 29–30), l'autre rattrapage, et
 * `ObservedOrderRoundDesk` les deux constats (annulation, retrait après coup),
 * dans leur unité de travail.
 *
 * Les deux guichets et `OpenStopsReader` vivent dans `DeliveryModule`, qui a leurs ports : d'où
 * l'import, et `useExisting`. Les deux lecteurs n'ont besoin que de la base et
 * de l'horloge, globales : `useClass`, comme `OrderDeliveryHistoryReader`.
 * `@Global` pour la raison des autres fils : le consommateur est
 * `lafoliecoffee/`, qui ne peut pas importer la livraison.
 */
@Global()
@Module({
  imports: [DeliveryModule],
  providers: [
    { provide: StopAdjustmentDesk, useExisting: ResolvingStopAdjustmentDesk },
    { provide: ObservedOrderRoundDesk, useExisting: ObservingOrderRoundDesk },
    { provide: OpenStopsReader, useExisting: ListingOpenStops },
    { provide: OpenStopOrdersReader, useClass: PrismaOpenStopOrdersReader },
    { provide: OrderLiveStopReader, useClass: PrismaOrderLiveStopReader },
  ],
  exports: [
    StopAdjustmentDesk,
    ObservedOrderRoundDesk,
    OpenStopsReader,
    OpenStopOrdersReader,
    OrderLiveStopReader,
  ],
})
export class CommerceStopAdjustmentModule {}
