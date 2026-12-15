import type { Provider, Type } from "@nestjs/common";

import { DecideOrderShortfallHandler } from "./application/commands/decide-order-shortfall.handler.js";
import { HandOverPackedAtCounterHandler } from "./application/commands/hand-over-packed-at-counter.handler.js";
import { GetCounterIncompleteHandoverHandler } from "./application/queries/get-counter-incomplete-handover.handler.js";
import { ShortfallDecisionSubjectReader } from "./domain/ports/shortfall-decision-subject.reader.js";
import { CounterShortfallDecisionReader } from "./domain/ports/counter-shortfall-decision.reader.js";
import { PrismaCounterShortfallDecisionReader } from "./infrastructure/prisma-counter-shortfall-decision.reader.js";
import { PrismaShortfallDecisionSubjectReader } from "./infrastructure/prisma-shortfall-decision-subject.reader.js";
import { ShortfallDeparture } from "./application/services/shortfall-departure.js";
import { WriteShortfallLetterHandler } from "./application/commands/write-shortfall-letter.handler.js";
import { GetShortfallLetterDraftHandler } from "./application/queries/get-shortfall-letter-draft.handler.js";
import { OrderBasketDiscountsReader } from "./domain/ports/order-basket-discounts.reader.js";
import { OrderBillingRepository } from "./domain/ports/order-billing.repository.js";
import { ShortfallDecisionReader } from "./domain/ports/shortfall-decision.reader.js";
import { ShortfallDecisionRepository } from "./domain/ports/shortfall-decision.repository.js";
import { ShortfallLetterReader } from "./domain/ports/shortfall-letter.reader.js";
import { OrderLinePriceLimitsReader } from "./domain/ports/order-line-price-limits.reader.js";
import { OrderFrozenAdjustmentsReader } from "./domain/ports/order-frozen-adjustments.reader.js";
import { PrismaOrderLinePriceLimitsReader } from "./infrastructure/prisma-order-line-price-limits.reader.js";
import { PrismaOrderFrozenAdjustmentsReader } from "./infrastructure/prisma-order-frozen-adjustments.reader.js";
import { ShortfallNoticeRepository } from "./domain/ports/shortfall-notice.repository.js";
import { AdminCounterIncompleteHandoverController } from "./http/admin-counter-incomplete-handover.controller.js";
import { AdminOrderShortfallController } from "./http/admin-order-shortfall.controller.js";
import { PrismaOrderBasketDiscountsReader } from "./infrastructure/prisma-order-basket-discounts.reader.js";
import { PrismaOrderBillingRepository } from "./infrastructure/prisma-order-billing.repository.js";
import { PrismaShortfallDecisionReader } from "./infrastructure/prisma-shortfall-decision.reader.js";
import { PrismaShortfallDecisionRepository } from "./infrastructure/prisma-shortfall-decision.repository.js";
import { PrismaShortfallLetterReader } from "./infrastructure/prisma-shortfall-letter.reader.js";
import { PrismaShortfallNoticeRepository } from "./infrastructure/prisma-shortfall-notice.repository.js";
import { OrderOfferedValueRevaluation } from "./domain/ports/order-offered-value-revaluation.js";
import { PrismaOrderOfferedValueRevaluation } from "./infrastructure/prisma-order-offered-value-revaluation.js";

/**
 * Les providers des lots E6b et E6c1 (plan
 * plan E6 (`documentation/commandes/bon-de-livraison.md`)) : la décision du
 * départ incomplet, la décision comme entrée du BL, et le solde de la
 * commande — et, lot E6d, « Écrire au client ». À part du module, qui dépasse déjà la taille d'un fichier. Le
 * guichet du colisage (`ShortfallDesk`) vient de `PackingFeedModule`.
 */
export const ORDER_SHORTFALL_PROVIDERS: readonly Provider[] = [
  DecideOrderShortfallHandler,
  ShortfallDeparture,
  // Le départ incomplet décidé au comptoir (2026-11-03) : le guichet du
  // retrait vient de `CommerceCounterHandoverModule`, celui du colisage de
  // `PackingFeedModule`.
  HandOverPackedAtCounterHandler,
  // Son aperçu, avant le geste (C1b, 2026-11-03) — trois lectures sans verrou.
  GetCounterIncompleteHandoverHandler,
  { provide: ShortfallDecisionSubjectReader, useClass: PrismaShortfallDecisionSubjectReader },
  { provide: CounterShortfallDecisionReader, useClass: PrismaCounterShortfallDecisionReader },
  { provide: ShortfallDecisionRepository, useClass: PrismaShortfallDecisionRepository },
  { provide: ShortfallDecisionReader, useClass: PrismaShortfallDecisionReader },
  { provide: OrderBasketDiscountsReader, useClass: PrismaOrderBasketDiscountsReader },
  { provide: OrderBillingRepository, useClass: PrismaOrderBillingRepository },
  { provide: OrderFrozenAdjustmentsReader, useClass: PrismaOrderFrozenAdjustmentsReader },
  // La limite de prix figée de chaque ligne : un geste commercial sur le bon s'y juge.
  { provide: OrderLinePriceLimitsReader, useClass: PrismaOrderLinePriceLimitsReader },
  // La valeur d'une offerte, que son livré corrigé recompose.
  { provide: OrderOfferedValueRevaluation, useClass: PrismaOrderOfferedValueRevaluation },
  WriteShortfallLetterHandler,
  GetShortfallLetterDraftHandler,
  { provide: ShortfallNoticeRepository, useClass: PrismaShortfallNoticeRepository },
  { provide: ShortfallLetterReader, useClass: PrismaShortfallLetterReader },
];

/**
 * Ce que les bons de livraison lisent et écrivent par les ports de la
 * commande — le sujet de la décision et les règles figées comprises, que le
 * livré corrigé juge et recompose (`le-pointage-et-les-rattrapages.md`).
 */
export const ORDER_SHORTFALL_EXPORTS = [
  ShortfallDecisionReader,
  OrderBasketDiscountsReader,
  OrderBillingRepository,
  ShortfallDecisionSubjectReader,
  OrderFrozenAdjustmentsReader,
  OrderLinePriceLimitsReader,
  OrderOfferedValueRevaluation,
] as const;

export const ORDER_SHORTFALL_CONTROLLERS: readonly Type[] = [
  AdminOrderShortfallController,
  AdminCounterIncompleteHandoverController,
];
