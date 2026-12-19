import type { Provider, Type } from "@nestjs/common";

import { PaidSeats } from "../seats/domain/ports/paid-seats.js";
import { PrismaPaidSeats } from "../seats/infrastructure/prisma-paid-seats.js";
import { FolieEventOrderSettlement } from "./application/folie-event-order-settlement.js";
import { LatePayment } from "./application/late-payment.js";
import { ListRefundsDueHandler } from "./application/list-refunds-due.js";
import { MarkRefundedByHandHandler } from "./application/mark-refunded-by-hand.js";
import { OpenPurchaseHandler } from "./application/open-purchase.js";
import { PaySelectionHandler } from "./application/pay-selection.js";
import { PaymentAbandonment } from "./application/payment-abandonment.js";
import { PurchaseBell } from "./application/purchase-bell.js";
import { PurchasePaidFacts } from "./application/purchase-paid-fact.js";
import { PurchaseFulfilment } from "./application/purchase-fulfilment.js";
import { PurchaseFunnel } from "./application/purchase-funnel.js";
import { PurchaseIssuer } from "./application/purchase-issuer.js";
import { PurchaseLocks } from "./application/purchase-locks.js";
import { PurchasePaymentStart } from "./application/purchase-payment-start.js";
import { PurchaseRefusal } from "./application/purchase-refusal.js";
import { PurchaseReader } from "./domain/ports/purchase.reader.js";
import { PurchaseRepository } from "./domain/ports/purchase.repository.js";
import { RefundsDueReader } from "./domain/ports/refunds-due.reader.js";
import { AdminRefundsController } from "./http/admin-refunds.controller.js";
import { PublicPurchasesController } from "./http/public-purchases.controller.js";
import {
  PrismaPurchaseReader,
  PrismaPurchaseRepository,
} from "./infrastructure/prisma-purchases.js";
import { PrismaRefundsDueReader } from "./infrastructure/prisma-refunds-due.reader.js";

/**
 * **La commande** (`plan-e4.md`, § 5.3) : ce que la billetterie monte pour
 * vendre — payer une sélection, encaisser (le sujet `folie_event_order` que
 * `appBootstrap` relie à `payment`), balayer les paiements échus, et la liste
 * « À rembourser ». Rangé à part pour que le module de la billetterie reste
 * lisible.
 */
export const PURCHASE_CONTROLLERS: readonly Type[] = [
  PublicPurchasesController,
  AdminRefundsController,
];

export const PURCHASE_PROVIDERS: readonly Provider[] = [
  { provide: PurchaseRepository, useClass: PrismaPurchaseRepository },
  { provide: PurchaseReader, useClass: PrismaPurchaseReader },
  { provide: RefundsDueReader, useClass: PrismaRefundsDueReader },
  { provide: PaidSeats, useClass: PrismaPaidSeats },
  PurchaseLocks,
  PurchaseBell,
  PurchaseIssuer,
  PurchaseRefusal,
  LatePayment,
  PurchaseFunnel,
  PurchasePaidFacts,
  PurchaseFulfilment,
  PurchasePaymentStart,
  PaymentAbandonment,
  FolieEventOrderSettlement,
  PaySelectionHandler,
  OpenPurchaseHandler,
  ListRefundsDueHandler,
  MarkRefundedByHandHandler,
];
