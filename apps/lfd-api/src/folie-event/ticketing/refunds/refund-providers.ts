import type { Provider, Type } from "@nestjs/common";

import { OrderRefundOutcomes } from "./application/order-refund-outcomes.js";
import { PurchaseRefunds } from "./application/purchase-refunds.js";
import { RefundPurchaseHandler } from "./application/refund-purchase.js";
import { RefundedTickets } from "./application/refunded-tickets.js";
import { OrderRefundProjection } from "./domain/ports/order-refund.projection.js";
import { PurchaseTicketsReader } from "./domain/ports/purchase-tickets.reader.js";
import { RefundDecisionRepository } from "./domain/ports/refund-decision.repository.js";
import { WholePurchaseRefunds } from "./domain/ports/whole-purchase-refunds.reader.js";
import { AdminPurchaseRefundsController } from "./http/admin-purchase-refunds.controller.js";
import { PrismaOrderRefundProjection } from "./infrastructure/prisma-order-refund.projection.js";
import { PrismaPurchaseTicketsReader } from "./infrastructure/prisma-purchase-tickets.reader.js";
import { PrismaRefundDecisionRepository } from "./infrastructure/prisma-refund-decision.repository.js";
import { PrismaWholePurchaseRefunds } from "./infrastructure/prisma-whole-purchase-refunds.js";

/**
 * **Le remboursement** (`plan-e5.md`, § 6) : ce que la billetterie sait de
 * l'argent rendu — la projection des issues de `payment`, et les décisions
 * de l'équipe, qui rendent des billets. Rangé à part pour que le module de la
 * billetterie reste lisible.
 */
export const REFUND_CONTROLLERS: readonly Type[] = [AdminPurchaseRefundsController];

export const REFUND_PROVIDERS: readonly Provider[] = [
  { provide: OrderRefundProjection, useClass: PrismaOrderRefundProjection },
  { provide: WholePurchaseRefunds, useClass: PrismaWholePurchaseRefunds },
  { provide: RefundDecisionRepository, useClass: PrismaRefundDecisionRepository },
  { provide: PurchaseTicketsReader, useClass: PrismaPurchaseTicketsReader },
  OrderRefundOutcomes,
  RefundedTickets,
  PurchaseRefunds,
  RefundPurchaseHandler,
];
