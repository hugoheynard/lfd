import type { Provider, Type } from "@nestjs/common";

import { AttachSignedManualQuoteHandler } from "./manual-invoicing/application/commands/attach-signed-manual-quote.handler.js";
import { CreateManualQuoteHandler } from "./manual-invoicing/application/commands/create-manual-quote.handler.js";
import { DeclineManualQuoteHandler } from "./manual-invoicing/application/commands/decline-manual-quote.handler.js";
import { DuplicateManualQuoteHandler } from "./manual-invoicing/application/commands/duplicate-manual-quote.handler.js";
import { InvoiceManualQuoteHandler } from "./manual-invoicing/application/commands/invoice-manual-quote.handler.js";
import { ReviseManualQuoteHandler } from "./manual-invoicing/application/commands/revise-manual-quote.handler.js";
import { SendManualQuoteNoticeHandler } from "./manual-invoicing/application/commands/send-manual-quote-notice.handler.js";
import { SendManualQuoteHandler } from "./manual-invoicing/application/commands/send-manual-quote.handler.js";
import { SendManualQuoteNotice } from "./manual-invoicing/application/handlers/send-manual-quote-notice.handler.js";
import { ManualQuoteAddressees } from "./manual-invoicing/application/manual-quote-addressees.js";
import { ManualQuoteDocuments } from "./manual-invoicing/application/manual-quote-documents.js";
import { ManualQuoteDrafting } from "./manual-invoicing/application/manual-quote-drafting.js";
import { ManualQuoteNoticeSender } from "./manual-invoicing/application/manual-quote-notice-sender.js";
import { ManualQuoteNoticeStatus } from "./manual-invoicing/application/manual-quote-notice-status.js";
import { ManualQuoteOpening } from "./manual-invoicing/application/manual-quote-opening.js";
import { ManualQuoteViews } from "./manual-invoicing/application/manual-quote-views.js";
import { GetManualQuoteDocumentHandler } from "./manual-invoicing/application/queries/get-manual-quote-document.handler.js";
import { GetManualQuoteSpecimenHandler } from "./manual-invoicing/application/queries/get-manual-quote-specimen.handler.js";
import { GetManualQuoteHandler } from "./manual-invoicing/application/queries/get-manual-quote.handler.js";
import { GetSignedManualQuoteHandler } from "./manual-invoicing/application/queries/get-signed-manual-quote.handler.js";
import { ListManualQuotesHandler } from "./manual-invoicing/application/queries/list-manual-quotes.handler.js";
import {
  ManualQuoteNumbering,
  ManualQuoteRepository,
  ManualQuotesReader,
} from "./manual-invoicing/domain/ports/manual-quote.repository.js";
import { AdminManualQuotesController } from "./manual-invoicing/http/admin-manual-quotes.controller.js";
import { PrismaManualQuoteNumbering } from "./manual-invoicing/infrastructure/prisma-manual-quote-numbering.js";
import { ManualQuoteEventQuotes } from "./manual-invoicing/infrastructure/manual-quote-event-quotes.js";
import {
  PrismaManualQuoteRepository,
  PrismaManualQuotesReader,
} from "./manual-invoicing/infrastructure/prisma-manual-quote.repository.js";

/**
 * Le devis libre (`plan-facture-libre.md`, § 2.6, § 2.12 decies) : ses ports,
 * ses gestes, ses lectures, son PDF et son e-mail.
 */
export const MANUAL_QUOTE_PROVIDERS: readonly Provider[] = [
  { provide: ManualQuoteRepository, useClass: PrismaManualQuoteRepository },
  { provide: ManualQuotesReader, useClass: PrismaManualQuotesReader },
  { provide: ManualQuoteNumbering, useClass: PrismaManualQuoteNumbering },
  ManualQuoteEventQuotes,
  ManualQuoteDrafting,
  ManualQuoteOpening,
  ManualQuoteAddressees,
  ManualQuoteDocuments,
  ManualQuoteNoticeSender,
  ManualQuoteNoticeStatus,
  ManualQuoteViews,
  SendManualQuoteNotice,
  CreateManualQuoteHandler,
  ReviseManualQuoteHandler,
  SendManualQuoteHandler,
  SendManualQuoteNoticeHandler,
  DeclineManualQuoteHandler,
  AttachSignedManualQuoteHandler,
  InvoiceManualQuoteHandler,
  DuplicateManualQuoteHandler,
  ListManualQuotesHandler,
  GetManualQuoteHandler,
  GetManualQuoteDocumentHandler,
  GetManualQuoteSpecimenHandler,
  GetSignedManualQuoteHandler,
];

export const MANUAL_QUOTE_CONTROLLERS: readonly Type[] = [AdminManualQuotesController];
