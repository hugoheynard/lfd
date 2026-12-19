import type { Provider } from "@nestjs/common";

import { OrderRefundOutcomes } from "./application/order-refund-outcomes.js";
import { OrderRefundProjection } from "./domain/ports/order-refund.projection.js";
import { WholePurchaseRefunds } from "./domain/ports/whole-purchase-refunds.reader.js";
import { PrismaOrderRefundProjection } from "./infrastructure/prisma-order-refund.projection.js";
import { PrismaWholePurchaseRefunds } from "./infrastructure/prisma-whole-purchase-refunds.js";

/**
 * **Le remboursement** (`plan-e5.md`, § 6) : ce que la billetterie sait de
 * l'argent rendu — la projection des issues de `payment`, et les décisions
 * de l'équipe. Rangé à part pour que le module de la billetterie reste lisible.
 */
export const REFUND_PROVIDERS: readonly Provider[] = [
  { provide: OrderRefundProjection, useClass: PrismaOrderRefundProjection },
  { provide: WholePurchaseRefunds, useClass: PrismaWholePurchaseRefunds },
  OrderRefundOutcomes,
];
