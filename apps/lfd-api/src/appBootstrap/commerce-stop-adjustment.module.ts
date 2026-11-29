import { Global, Module } from "@nestjs/common";

import { ListingOpenStops } from "../delivery/application/listing-open-stops.js";
import { ResolvingStopAdjustmentDesk } from "../delivery/application/resolving-stop-adjustment.desk.js";
import { OpenStopsReader, StopAdjustmentDesk } from "../delivery/channels/commerce/index.js";
import { DeliveryModule } from "../delivery/delivery.module.js";

/**
 * **Le rattrapage d'un arrêt resté ouvert, relié**
 * (`documentation/comptabilite/facturation/plan-pointage-avant-facture.md`,
 * § 19) : la livraison déclare ET implémente `StopAdjustmentDesk` et
 * `OpenStopsReader`, la comptabilité les appelle — le guichet dans l'unité de
 * travail de sa trace.
 *
 * Les adaptateurs vivent dans `DeliveryModule`, qui a ses ports : d'où
 * l'import, et `useExisting`. `@Global` pour la raison des autres fils : le
 * consommateur est `lafoliecoffee/`, qui ne peut pas importer la livraison.
 */
@Global()
@Module({
  imports: [DeliveryModule],
  providers: [
    { provide: StopAdjustmentDesk, useExisting: ResolvingStopAdjustmentDesk },
    { provide: OpenStopsReader, useExisting: ListingOpenStops },
  ],
  exports: [StopAdjustmentDesk, OpenStopsReader],
})
export class CommerceStopAdjustmentModule {}
