import type { Provider } from "@nestjs/common";

import { RequestClosureInvoiceNoticesHandler } from "./application/commands/request-closure-invoice-notices.handler.js";
import { SendHeldInvoiceNotice } from "./application/handlers/send-held-invoice-notice.handler.js";
import { InvoiceNoticeHolding } from "./application/services/invoice-notice-holding.js";
import {
  InvoiceNoticeHolder,
  InvoiceNoticeHoldReader,
  InvoiceNoticeSendRequests,
  InvoiceNoticeSentMarks,
  SingleInvoiceNoticeSendRequests,
} from "./domain/ports/invoice-notice-holds.js";
import { PrismaInvoiceNoticeHolds } from "./infrastructure/prisma-invoice-notice-holds.js";

/**
 * Émettre, puis envoyer (plan `plan-page-procedure-de-prelevement.md`, § 14) :
 * la retenue de l'e-mail « Votre facture » hors du mode automatique, le clic
 * « Envoyer aux clients » et son abonné. Une table, cinq ports (le cinquième :
 * « Envoyer la facture » d'une facture libre).
 */
export const INVOICE_NOTICE_HOLD_PROVIDERS: readonly Provider[] = [
  PrismaInvoiceNoticeHolds,
  { provide: InvoiceNoticeHoldReader, useExisting: PrismaInvoiceNoticeHolds },
  { provide: InvoiceNoticeHolder, useExisting: PrismaInvoiceNoticeHolds },
  { provide: InvoiceNoticeSendRequests, useExisting: PrismaInvoiceNoticeHolds },
  { provide: InvoiceNoticeSentMarks, useExisting: PrismaInvoiceNoticeHolds },
  { provide: SingleInvoiceNoticeSendRequests, useExisting: PrismaInvoiceNoticeHolds },
  InvoiceNoticeHolding,
  RequestClosureInvoiceNoticesHandler,
  SendHeldInvoiceNotice,
];
