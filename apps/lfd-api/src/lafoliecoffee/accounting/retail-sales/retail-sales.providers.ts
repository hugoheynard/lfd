import type { Provider, Type } from "@nestjs/common";

import { EstablishRetailInvoiceHandler } from "./application/commands/establish-retail-invoice.handler.js";
import { RecordPastRetailSaleHandler } from "./application/commands/record-past-retail-sale.handler.js";
import { RecordRetailSaleHandler } from "./application/commands/record-retail-sale.handler.js";
import { RetryRetailSaleHandler } from "./application/commands/retry-retail-sale.handler.js";
import { SendRetailInvoiceNoticeHandler } from "./application/commands/send-retail-invoice-notice.handler.js";
import { SetRetailSalesStartHandler } from "./application/commands/set-retail-sales-start.handler.js";
import { RecordRetailSaleOnBillingSettled } from "./application/handlers/record-retail-sale-on-billing-settled.handler.js";
import { RecordRetailSaleOnPaid } from "./application/handlers/record-retail-sale-on-paid.handler.js";
import { RecordRetailSaleOnRefundReversed } from "./application/handlers/record-retail-sale-on-refund-reversed.handler.js";
import { RecordRetailSaleOnRefundSucceeded } from "./application/handlers/record-retail-sale-on-refund-succeeded.handler.js";
import { GetAdminRetailReceiptPdfHandler } from "./application/queries/get-admin-retail-receipt-pdf.handler.js";
import { GetMyRetailReceiptPdfHandler } from "./application/queries/get-my-retail-receipt-pdf.handler.js";
import { GetRetailInvoiceDeskHandler } from "./application/queries/get-retail-invoice-desk.handler.js";
import { GetRetailReceiptSpecimenHandler } from "./application/queries/get-retail-receipt-specimen.handler.js";
import { GetRetailSalesStateHandler } from "./application/queries/get-retail-sales-state.handler.js";
import { PastRetailSaleDesk } from "./application/services/past-retail-sale-desk.js";
import { PastRetailSaleEligibility } from "./application/services/past-retail-sale-eligibility.js";
import { RetailInvoiceEligibility } from "./application/services/retail-invoice-eligibility.js";
import { RetailReceiptDocuments } from "./application/services/retail-receipt-documents.js";
import { RetailSaleRecorder } from "./application/services/retail-sale-recorder.js";
import { ClientRetailSaleReader } from "./domain/ports/client-retail-sale.reader.js";
import { RetailBuyerPrefillReader } from "./domain/ports/retail-buyer-prefill.reader.js";
import { RetailLedgerReader } from "./domain/ports/retail-ledger.reader.js";
import { RetailOrderMoneyReader, RetailOrderReader } from "./domain/ports/retail-order.reader.js";
import { RetailSaleRepository } from "./domain/ports/retail-sale.repository.js";
import {
  RetailSalesStartConditionsReader,
  RetailSalesStartRepository,
} from "./domain/ports/retail-sales-start.repository.js";
import { RetailSalesStateReader } from "./domain/ports/retail-sales-state.reader.js";
import { UnrecordedRetailSales } from "./domain/ports/unrecorded-retail-sales.js";
import { AdminOrderRetailInvoiceController } from "./http/admin-order-retail-invoice.controller.js";
import { AdminOrderRetailReceiptController } from "./http/admin-order-retail-receipt.controller.js";
import { AdminRetailReceiptSpecimenController } from "./http/admin-retail-receipt-specimen.controller.js";
import { AdminRetailSalesStartController } from "./http/admin-retail-sales-start.controller.js";
import { AdminRetailSalesController } from "./http/admin-retail-sales.controller.js";
import { MyRetailReceiptController } from "./http/my-retail-receipt.controller.js";
import { CardRetailOrderMoneyReader } from "./infrastructure/card-retail-order-money.reader.js";
import { PrismaClientRetailSaleReader } from "./infrastructure/prisma-client-retail-sale.reader.js";
import { PrismaOrderRetailSaleReader } from "./infrastructure/prisma-order-retail-sale.reader.js";
import { PrismaRetailBuyerPrefillReader } from "./infrastructure/prisma-retail-buyer-prefill.reader.js";
import { PrismaRetailLedgerReader } from "./infrastructure/prisma-retail-ledger.reader.js";
import { PrismaRetailOrderReader } from "./infrastructure/prisma-retail-order.reader.js";
import { PrismaRetailSaleRepository } from "./infrastructure/prisma-retail-sale.repository.js";
import {
  PrismaRetailSalesStartConditionsReader,
  PrismaRetailSalesStartRepository,
} from "./infrastructure/prisma-retail-sales-start.repository.js";
import { PrismaRetailSalesStateReader } from "./infrastructure/prisma-retail-sales-state.reader.js";
import { PrismaUnrecordedRetailSales } from "./infrastructure/prisma-unrecorded-retail-sales.js";

/** Les ventes aux particuliers : leur enregistrement, leurs mouvements, leur date de départ, leur reçu, leur facture. */
export const RETAIL_SALES_PROVIDERS: readonly Provider[] = [
  { provide: RetailSaleRepository, useClass: PrismaRetailSaleRepository },
  { provide: RetailOrderReader, useClass: PrismaRetailOrderReader },
  { provide: RetailOrderMoneyReader, useClass: CardRetailOrderMoneyReader },
  { provide: RetailSalesStartRepository, useClass: PrismaRetailSalesStartRepository },
  { provide: RetailSalesStartConditionsReader, useClass: PrismaRetailSalesStartConditionsReader },
  { provide: RetailLedgerReader, useClass: PrismaRetailLedgerReader },
  { provide: RetailSalesStateReader, useClass: PrismaRetailSalesStateReader },
  { provide: UnrecordedRetailSales, useClass: PrismaUnrecordedRetailSales },
  PrismaOrderRetailSaleReader,
  PrismaClientRetailSaleReader,
  { provide: ClientRetailSaleReader, useExisting: PrismaClientRetailSaleReader },
  RetailReceiptDocuments,
  GetMyRetailReceiptPdfHandler,
  GetAdminRetailReceiptPdfHandler,
  GetRetailReceiptSpecimenHandler,
  { provide: RetailBuyerPrefillReader, useClass: PrismaRetailBuyerPrefillReader },
  RetailInvoiceEligibility,
  EstablishRetailInvoiceHandler,
  SendRetailInvoiceNoticeHandler,
  GetRetailInvoiceDeskHandler,
  RetailSaleRecorder,
  RecordRetailSaleHandler,
  PastRetailSaleEligibility,
  PastRetailSaleDesk,
  RecordPastRetailSaleHandler,
  RetryRetailSaleHandler,
  SetRetailSalesStartHandler,
  GetRetailSalesStateHandler,
  RecordRetailSaleOnPaid,
  RecordRetailSaleOnBillingSettled,
  RecordRetailSaleOnRefundSucceeded,
  RecordRetailSaleOnRefundReversed,
];

export const RETAIL_SALES_CONTROLLERS: readonly Type[] = [
  AdminRetailSalesController,
  AdminRetailSalesStartController,
  AdminOrderRetailReceiptController,
  AdminOrderRetailInvoiceController,
  MyRetailReceiptController,
  AdminRetailReceiptSpecimenController,
];
