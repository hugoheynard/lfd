import type { Provider, Type } from "@nestjs/common";

import { SupplierLiabilityReader } from "./channels/supplier-liability.reader.js";
import { AcceptSupplierInvoiceGapHandler } from "./supplier-invoice/application/accept-supplier-invoice-gap.js";
import { CancelSupplierInvoiceHandler } from "./supplier-invoice/application/cancel-supplier-invoice.js";
import { ChangeSupplierInvoiceDetailsHandler } from "./supplier-invoice/application/change-supplier-invoice-details.js";
import { DraftSupplierInvoiceHandler } from "./supplier-invoice/application/draft-supplier-invoice.js";
import { GetSupplierInvoiceHandler } from "./supplier-invoice/application/get-supplier-invoice.js";
import { InvoiceFiguresSource } from "./supplier-invoice/application/invoice-figures-source.js";
import { ListSupplierInvoicesHandler } from "./supplier-invoice/application/list-supplier-invoices.js";
import { ListSupplierLiabilitiesHandler } from "./supplier-invoice/application/list-supplier-liabilities.js";
import { RemoveSupplierInvoiceLineHandler } from "./supplier-invoice/application/remove-supplier-invoice-line.js";
import { ReverseSupplierInvoiceHandler } from "./supplier-invoice/application/reverse-supplier-invoice.js";
import { SetSupplierInvoiceLineHandler } from "./supplier-invoice/application/set-supplier-invoice-line.js";
import { ValidateSupplierInvoiceHandler } from "./supplier-invoice/application/validate-supplier-invoice.js";
import { InvoiceNumberHolders } from "./supplier-invoice/domain/ports/invoice-number-holders.js";
import {
  InvoiceableItemsHold,
  InvoiceableItemsReader,
  OrderedItemsReader,
} from "./supplier-invoice/domain/ports/invoiceable-items.js";
import { SupplierInvoiceReader } from "./supplier-invoice/domain/ports/supplier-invoice.reader.js";
import { SupplierInvoiceRepository } from "./supplier-invoice/domain/ports/supplier-invoice.repository.js";
import { ValidatedInvoiceLines } from "./supplier-invoice/domain/ports/validated-invoice-lines.js";
import { ValidatedInvoicePieces } from "./supplier-invoice/domain/ports/validated-invoice-pieces.js";
import { AdminSupplierInvoicesController } from "./supplier-invoice/http/admin-supplier-invoices.controller.js";
import { PrismaInvoiceNumberHolders } from "./supplier-invoice/infrastructure/prisma-invoice-number-holders.js";
import {
  PrismaInvoiceableItemsHold,
  PrismaInvoiceableItemsReader,
  PrismaOrderedItemsReader,
} from "./supplier-invoice/infrastructure/prisma-invoiceable-items.js";
import { PrismaSupplierInvoiceReader } from "./supplier-invoice/infrastructure/prisma-supplier-invoice.reader.js";
import { PrismaSupplierInvoiceRepository } from "./supplier-invoice/infrastructure/prisma-supplier-invoice.repository.js";
import { PrismaSupplierLiabilityReader } from "./supplier-invoice/infrastructure/prisma-supplier-liability.reader.js";
import { PrismaValidatedInvoiceLines } from "./supplier-invoice/infrastructure/prisma-validated-invoice-lines.js";
import { PrismaValidatedInvoicePieces } from "./supplier-invoice/infrastructure/prisma-validated-invoice-pieces.js";

export const SUPPLIER_INVOICE_CONTROLLERS: readonly Type[] = [AdminSupplierInvoicesController];

/** **Les factures fournisseur, câblées** (`documentation/folie-shop/plan-stock.md`, § 4.7, § 11). */
export const SUPPLIER_INVOICE_PROVIDERS: readonly Provider[] = [
  { provide: SupplierInvoiceRepository, useClass: PrismaSupplierInvoiceRepository },
  { provide: SupplierInvoiceReader, useClass: PrismaSupplierInvoiceReader },
  { provide: InvoiceNumberHolders, useClass: PrismaInvoiceNumberHolders },
  { provide: InvoiceableItemsReader, useClass: PrismaInvoiceableItemsReader },
  { provide: OrderedItemsReader, useClass: PrismaOrderedItemsReader },
  { provide: InvoiceableItemsHold, useClass: PrismaInvoiceableItemsHold },
  { provide: ValidatedInvoicePieces, useClass: PrismaValidatedInvoicePieces },
  { provide: ValidatedInvoiceLines, useClass: PrismaValidatedInvoiceLines },
  { provide: SupplierLiabilityReader, useClass: PrismaSupplierLiabilityReader },
  InvoiceFiguresSource,
  DraftSupplierInvoiceHandler,
  ChangeSupplierInvoiceDetailsHandler,
  SetSupplierInvoiceLineHandler,
  RemoveSupplierInvoiceLineHandler,
  AcceptSupplierInvoiceGapHandler,
  ValidateSupplierInvoiceHandler,
  ReverseSupplierInvoiceHandler,
  CancelSupplierInvoiceHandler,
  ListSupplierInvoicesHandler,
  GetSupplierInvoiceHandler,
  ListSupplierLiabilitiesHandler,
];
