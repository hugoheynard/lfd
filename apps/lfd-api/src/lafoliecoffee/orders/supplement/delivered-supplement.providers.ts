import type { Provider } from "@nestjs/common";

import { DeliveredSupplementDesking } from "./application/services/delivered-supplement-desking.js";
import { DeliveredSupplementJudge } from "./application/services/delivered-supplement-judge.js";
import { DeliveredSupplementPlacingService } from "./application/services/delivered-supplement-placing.service.js";
import { OrderAdjustmentsReading } from "./application/services/order-adjustments-reading.js";
import { DeliveredSupplementWriting } from "./application/services/delivered-supplement-writing.js";
import { SupplementPricing } from "./application/services/supplement-pricing.js";
import { DeliveredSupplementDesk } from "./domain/ports/delivered-supplement.desk.js";
import { DeliveredSupplementPlacing } from "./domain/ports/delivered-supplement-placing.js";
import { GestureSupplementHistoryReader } from "./domain/ports/gesture-supplement-history.reader.js";
import { GestureSupplementsReader } from "./domain/ports/gesture-supplements.reader.js";
import { MovableGestureOrdersReader } from "./domain/ports/movable-gesture-orders.reader.js";
import { OrderSubstitutionsReader } from "./domain/ports/order-substitutions.reader.js";
import { OrderSupplementLinksReader } from "./domain/ports/order-supplement-links.reader.js";
import { SupplementLinks } from "./domain/ports/supplement-links.js";
import { SupplementPricer } from "./domain/ports/supplement-pricer.js";
import { SupplementOriginReader } from "./domain/ports/supplement-origin.reader.js";
import { PrismaGestureSupplementHistoryReader } from "./infrastructure/prisma-gesture-supplement-history.reader.js";
import { PrismaGestureSupplementsReader } from "./infrastructure/prisma-gesture-supplements.reader.js";
import { PrismaMovableGestureOrdersReader } from "./infrastructure/prisma-movable-gesture-orders.reader.js";
import { PrismaOrderSubstitutionsReader } from "./infrastructure/prisma-order-substitutions.reader.js";
import { PrismaOrderSupplementLinksReader } from "./infrastructure/prisma-order-supplement-links.reader.js";
import { PrismaSupplementLinks } from "./infrastructure/prisma-supplement-links.js";
import { PrismaSupplementOriginReader } from "./infrastructure/prisma-supplement-origin.reader.js";

/**
 * Les providers du **complément constaté après coup** (lot P7,
 * `documentation/comptabilite/facturation/le-pointage-et-les-rattrapages.md` révisé par le § 36) : le guichet publié à la validation à deux de la
 * comptabilité (`DeliveredSupplementDesk`, exporté), son juge, son chiffrage
 * au jour de la passation de l'origine, ses écritures, et les deux
 * adaptateurs des commandes. Ce que les bons de livraison répondent (le bon
 * de l'origine, son engagement, le bon né remis) vient de
 * `appBootstrap/wiring/packing/delivery-note-planning.module.ts`. À part du module, qui
 * dépasse déjà la taille d'un fichier.
 *
 * Le remplacement d'un article (P7b, § 35, partie 7) vit dans les bons de
 * livraison : les commandes lui publient les deux moitiés du complément sous
 * le verrou de l'appelant (`DeliveredSupplementPlacing`) et la lecture des
 * remplacements pour le papier des bons (`OrderSubstitutionsReader`), et les
 * liens de complément que la fiche et le bon lisent (`OrderSupplementLinksReader`),
 * et les compléments de geste commercial : leurs articles (`GestureSupplementsReader`), et
 * ce qu'il faut pour les ramener sur le bon (`MovableGestureOrdersReader`).
 */
export const DELIVERED_SUPPLEMENT_PROVIDERS: readonly Provider[] = [
  { provide: SupplementPricer, useClass: SupplementPricing },
  DeliveredSupplementJudge,
  DeliveredSupplementWriting,
  { provide: DeliveredSupplementDesk, useClass: DeliveredSupplementDesking },
  { provide: DeliveredSupplementPlacing, useClass: DeliveredSupplementPlacingService },
  { provide: OrderSubstitutionsReader, useClass: PrismaOrderSubstitutionsReader },
  { provide: OrderSupplementLinksReader, useClass: PrismaOrderSupplementLinksReader },
  { provide: GestureSupplementsReader, useClass: PrismaGestureSupplementsReader },
  { provide: GestureSupplementHistoryReader, useClass: PrismaGestureSupplementHistoryReader },
  { provide: MovableGestureOrdersReader, useClass: PrismaMovableGestureOrdersReader },
  { provide: SupplementOriginReader, useClass: PrismaSupplementOriginReader },
  { provide: SupplementLinks, useClass: PrismaSupplementLinks },
  OrderAdjustmentsReading,
];
