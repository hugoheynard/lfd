import type { Provider, Type } from "@nestjs/common";

import { SetOrderInvoiceSeparationHandler } from "./application/commands/set-order-invoice-separation.handler.js";
import { GetSeparateInvoiceAcceptanceHandler } from "./application/queries/get-separate-invoice-acceptance.handler.js";
import { GetOrderInvoiceSeparationHandler } from "./application/queries/get-order-invoice-separation.handler.js";
import { OrderInvoiceSeparationReader } from "./domain/ports/order-invoice-separation.reader.js";
import { OrderInvoiceSeparationRepository } from "./domain/ports/order-invoice-separation.repository.js";
import { AdminOrderInvoiceSeparationController } from "./http/admin-order-invoice-separation.controller.js";
import { MySeparateInvoiceController } from "./http/my-separate-invoice.controller.js";
import { OrderSeparateInvoiceReadings } from "./infrastructure/order-separate-invoice-readings.js";
import { PrismaOrderInvoiceSeparationRepository } from "./infrastructure/prisma-order-invoice-separation.repository.js";

/**
 * « Facturer à part » une commande (plan
 * `plan-facturer-une-commande-a-part.md`) : le geste de l'équipe et ce que la
 * fiche en montre. À part du module, qui dépasse déjà la taille d'un fichier.
 * `AccountOrderEngagementReader`, `QuotedOrdersReader` et
 * `PayerCommitmentRequirements` sont reliés comme pour l'engagement
 * budgétaire ; `ExpectedInvoicePeriodReader` l'est avec le premier.
 * `OrderSeparateInvoiceReadings` le dit au client sur ses commandes. La case du
 * panier lit `SeparateInvoiceChoicePolicy`, qui vient de
 * `SeparateInvoiceChoicePolicyModule`.
 */
export const ORDER_INVOICE_SEPARATION_PROVIDERS: readonly Provider[] = [
  SetOrderInvoiceSeparationHandler,
  GetOrderInvoiceSeparationHandler,
  GetSeparateInvoiceAcceptanceHandler,
  OrderSeparateInvoiceReadings,
  { provide: OrderInvoiceSeparationRepository, useClass: PrismaOrderInvoiceSeparationRepository },
  { provide: OrderInvoiceSeparationReader, useClass: PrismaOrderInvoiceSeparationRepository },
];

export const ORDER_INVOICE_SEPARATION_CONTROLLERS: readonly Type[] = [
  AdminOrderInvoiceSeparationController,
  MySeparateInvoiceController,
];
