import type { Provider, Type } from "@nestjs/common";

import { AskRefundHandler } from "./application/ask-refund.js";
import { EventCancellationRefunds } from "./application/event-cancellation-refunds.js";
import { PreviewEventCancellationHandler } from "./application/preview-event-cancellation.js";
import { SweepEventCancellationRefundsHandler } from "./application/sweep-event-cancellation-refunds.js";
import { TotalRefundHandler } from "./application/total-refund.js";
import { TotalRefundWishesHandler } from "./application/total-refund-wishes.js";
import { TrackEventRefundsHandler } from "./application/track-event-refunds.js";
import { ListRefundWishesHandler } from "./application/list-refund-wishes.js";
import { OrderRefundOutcomes } from "./application/order-refund-outcomes.js";
import { PreviewRefundHandler } from "./application/preview-refund.js";
import { PurchaseRefunds } from "./application/purchase-refunds.js";
import { RefundPurchaseHandler } from "./application/refund-purchase.js";
import { RefundWishGranting } from "./application/refund-wish-granting.js";
import { RefundedTickets } from "./application/refunded-tickets.js";
import { ValidateRefundWishesHandler } from "./application/validate-refund-wishes.js";
import { WishedTickets } from "./application/wished-tickets.js";
import { CancellationPreviewReader } from "./domain/ports/cancellation-preview.reader.js";
import { DueCancellationRefundsReader } from "./domain/ports/due-cancellation-refunds.reader.js";
import { RefundTrackingReader } from "./domain/ports/refund-tracking.reader.js";
import { OrderRefundProjection } from "./domain/ports/order-refund.projection.js";
import { PendingRefundWishesReader } from "./domain/ports/pending-refund-wishes.reader.js";
import { PurchaseRefundWishes } from "./domain/ports/purchase-refund-wishes.reader.js";
import { PurchaseTicketsReader } from "./domain/ports/purchase-tickets.reader.js";
import { RefundDecisionRepository } from "./domain/ports/refund-decision.repository.js";
import { RefundWishRepository } from "./domain/ports/refund-wish.repository.js";
import { WholePurchaseRefunds } from "./domain/ports/whole-purchase-refunds.reader.js";
import { AdminEventCancellationController } from "./http/admin-event-cancellation.controller.js";
import { EventCancellationSweepController } from "./http/event-cancellation-sweep.controller.js";
import { AdminPurchaseRefundsController } from "./http/admin-purchase-refunds.controller.js";
import { AdminRefundWishesController } from "./http/admin-refund-wishes.controller.js";
import { PublicRefundWishesController } from "./http/public-refund-wishes.controller.js";
import { PrismaCancellationPreviewReader } from "./infrastructure/prisma-cancellation-preview.reader.js";
import { PrismaDueCancellationRefundsReader } from "./infrastructure/prisma-due-cancellation-refunds.reader.js";
import { PrismaRefundTrackingReader } from "./infrastructure/prisma-refund-tracking.reader.js";
import { PrismaOrderRefundProjection } from "./infrastructure/prisma-order-refund.projection.js";
import { PrismaPendingRefundWishesReader } from "./infrastructure/prisma-pending-refund-wishes.reader.js";
import { PrismaPurchaseRefundWishes } from "./infrastructure/prisma-purchase-refund-wishes.js";
import { PrismaPurchaseTicketsReader } from "./infrastructure/prisma-purchase-tickets.reader.js";
import { PrismaRefundDecisionRepository } from "./infrastructure/prisma-refund-decision.repository.js";
import { PrismaRefundWishes } from "./infrastructure/prisma-refund-wishes.js";
import { PrismaWholePurchaseRefunds } from "./infrastructure/prisma-whole-purchase-refunds.js";
import { CancellationRefundFailures } from "./application/cancellation-refund-failures.js";
import { RetryCancellationRefundHandler } from "./application/retry-cancellation-refund.js";
import { CancellationRefundFailureRepository } from "./domain/ports/cancellation-refund-failure.repository.js";
import { PrismaCancellationRefundFailureRepository } from "./infrastructure/prisma-cancellation-refund-failure.repository.js";

/**
 * **Le remboursement** (`plan-e5.md`, § 6 et § 12.5) : ce que la billetterie
 * sait de l'argent rendu — la projection des issues de `payment`, les
 * décisions de l'équipe, qui rendent des billets, et les demandes des
 * acheteurs, qu'elle valide en lot ; l'exécuteur des soirées annulées, leur
 * aperçu et leur suivi. Rangé à part pour que le module de la
 * billetterie reste lisible.
 */
export const REFUND_CONTROLLERS: readonly Type[] = [
  AdminPurchaseRefundsController,
  AdminRefundWishesController,
  PublicRefundWishesController,
  AdminEventCancellationController,
  EventCancellationSweepController,
];

export const REFUND_PROVIDERS: readonly Provider[] = [
  { provide: OrderRefundProjection, useClass: PrismaOrderRefundProjection },
  { provide: WholePurchaseRefunds, useClass: PrismaWholePurchaseRefunds },
  { provide: RefundDecisionRepository, useClass: PrismaRefundDecisionRepository },
  { provide: PurchaseTicketsReader, useClass: PrismaPurchaseTicketsReader },
  { provide: RefundWishRepository, useClass: PrismaRefundWishes },
  { provide: PendingRefundWishesReader, useClass: PrismaPendingRefundWishesReader },
  { provide: PurchaseRefundWishes, useClass: PrismaPurchaseRefundWishes },
  OrderRefundOutcomes,
  RefundedTickets,
  PurchaseRefunds,
  RefundPurchaseHandler,
  PreviewRefundHandler,
  TotalRefundHandler,
  WishedTickets,
  RefundWishGranting,
  AskRefundHandler,
  ValidateRefundWishesHandler,
  ListRefundWishesHandler,
  TotalRefundWishesHandler,
  { provide: CancellationPreviewReader, useClass: PrismaCancellationPreviewReader },
  { provide: DueCancellationRefundsReader, useClass: PrismaDueCancellationRefundsReader },
  { provide: RefundTrackingReader, useClass: PrismaRefundTrackingReader },
  EventCancellationRefunds,
  {
    provide: CancellationRefundFailureRepository,
    useClass: PrismaCancellationRefundFailureRepository,
  },
  CancellationRefundFailures,
  RetryCancellationRefundHandler,
  PreviewEventCancellationHandler,
  TrackEventRefundsHandler,
  SweepEventCancellationRefundsHandler,
];
