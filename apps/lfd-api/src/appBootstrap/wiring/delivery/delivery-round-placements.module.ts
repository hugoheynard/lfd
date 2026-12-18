import { Global, Module } from "@nestjs/common";

import { OrdersOnRoundReader } from "../../../delivery/channels/commerce/index.js";
import {
  OrderRoundHistoryReader,
  RoundPlacementsReader,
} from "../../../delivery/channels/handover/index.js";
import { PrismaOrderRoundHistoryReader } from "../../../delivery/infrastructure/prisma-order-round-history.reader.js";
import { PrismaOrdersOnRoundReader } from "../../../delivery/infrastructure/prisma-orders-on-round.reader.js";
import { PrismaRoundPlacementsReader } from "../../../delivery/infrastructure/prisma-round-placements.reader.js";

/**
 * **La place des commandes dans les tournées, reliée** (2026-10-06) — la
 * livraison déclare et implémente, le retrait lit pour sa Feuille de route.
 *
 * Module à part plutôt que `DeliveryHandoverFeedModule` : celui-ci importe
 * `HandoverModule`, qui est justement le consommateur. `@Global` pour la
 * raison des autres fils : le retrait ne peut pas importer `DeliveryModule`.
 *
 * Il relie aussi « déjà sur une tournée ? », lu par le retrait après coup et
 * par les bons à constater du commerce.
 */
@Global()
@Module({
  providers: [
    { provide: RoundPlacementsReader, useClass: PrismaRoundPlacementsReader },
    { provide: OrderRoundHistoryReader, useClass: PrismaOrderRoundHistoryReader },
    { provide: OrdersOnRoundReader, useClass: PrismaOrdersOnRoundReader },
  ],
  exports: [RoundPlacementsReader, OrderRoundHistoryReader, OrdersOnRoundReader],
})
export class DeliveryRoundPlacementsModule {}
