import type { Provider, Type } from "@nestjs/common";

import { DownloadPurchaseInvoiceHandler } from "./application/download-purchase-invoice.js";
import { EventInvoiceRequests } from "./application/event-invoice-requests.js";
import { InvoicePaidPurchase } from "./application/invoice-paid-purchase.js";
import { InvoiceRendering } from "./application/invoice-rendering.js";
import { ListInvoiceRefusalsHandler } from "./application/list-invoice-refusals.js";
import { PurchaseCreditNotes } from "./application/purchase-credit-notes.js";
import { PurchaseInvoicing } from "./application/purchase-invoicing.js";
import { ReadinessBuyerInvoicing } from "./application/readiness-buyer-invoicing.js";
import { RetryPurchaseInvoiceHandler } from "./application/retry-purchase-invoice.js";
import { BuyerInvoicing } from "./domain/ports/buyer-invoicing.js";
import { InvoiceRefusalsReader } from "./domain/ports/invoice-refusals.reader.js";
import { PurchaseInvoiceAccessReader } from "./domain/ports/purchase-invoice-access.reader.js";
import { PurchaseInvoiceLedger } from "./domain/ports/purchase-invoice-ledger.js";
import { PurchaseInvoiceReader } from "./domain/ports/purchase-invoice.reader.js";
import { AdminPurchaseInvoicesController } from "./http/admin-purchase-invoices.controller.js";
import { PublicPurchaseInvoicesController } from "./http/public-purchase-invoices.controller.js";
import { PrismaInvoiceRefusalsReader } from "./infrastructure/prisma-invoice-refusals.reader.js";
import { PrismaPurchaseInvoiceAccessReader } from "./infrastructure/prisma-purchase-invoice-access.reader.js";
import { PrismaPurchaseInvoiceLedger } from "./infrastructure/prisma-purchase-invoice-ledger.js";
import { PrismaPurchaseInvoiceReader } from "./infrastructure/prisma-purchase-invoice.reader.js";
import { RefundCreditNotes } from "../refunds/domain/ports/refund-credit-notes.js";

/**
 * **La facture des achats** (`plan-e5.md`, § 6.6 et § 12.5) : chaque commande
 * payée a sa facture, demandée par l'abonné du fait
 * `folie_event_purchase.paid` ; chaque remboursement d'une commande facturée,
 * son avoir. `EventInvoiceRequests` est la seule porte vers `invoicing`.
 * Rangée à part pour que le module de la billetterie reste lisible.
 */
export const INVOICE_CONTROLLERS: readonly Type[] = [
  AdminPurchaseInvoicesController,
  PublicPurchaseInvoicesController,
];

export const INVOICE_PROVIDERS: readonly Provider[] = [
  { provide: PurchaseInvoiceLedger, useClass: PrismaPurchaseInvoiceLedger },
  { provide: PurchaseInvoiceReader, useClass: PrismaPurchaseInvoiceReader },
  { provide: InvoiceRefusalsReader, useClass: PrismaInvoiceRefusalsReader },
  { provide: PurchaseInvoiceAccessReader, useClass: PrismaPurchaseInvoiceAccessReader },
  { provide: BuyerInvoicing, useClass: ReadinessBuyerInvoicing },
  EventInvoiceRequests,
  PurchaseCreditNotes,
  { provide: RefundCreditNotes, useExisting: PurchaseCreditNotes },
  PurchaseInvoicing,
  InvoiceRendering,
  InvoicePaidPurchase,
  RetryPurchaseInvoiceHandler,
  ListInvoiceRefusalsHandler,
  DownloadPurchaseInvoiceHandler,
];
