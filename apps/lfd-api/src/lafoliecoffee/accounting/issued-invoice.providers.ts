import type { Provider } from "@nestjs/common";

import { AppConfig } from "../../platform/config/app-config.js";
import { DeclareInvoicePaymentHandler } from "./application/commands/declare-invoice-payment.handler.js";
import { ExportInvoiceRecapArchiveHandler } from "./application/queries/export-invoice-recap-archive.handler.js";
import { RecordInvoiceDownloadHandler } from "./application/commands/record-invoice-download.handler.js";
import { ResendInvoiceNoticeHandler } from "./application/commands/resend-invoice-notice.handler.js";
import { RenderCreditNoteDocument } from "./application/handlers/render-credit-note-document.handler.js";
import { SendInvoiceNotice } from "./application/handlers/send-invoice-notice.handler.js";
import { ExportMyCompanyInvoicesArchiveHandler } from "./application/queries/export-my-company-invoices-archive.handler.js";
import { GetIssuedInvoiceDocumentHandler } from "./application/queries/get-issued-invoice-document.handler.js";
import { GetInvoiceSpecimenHandler } from "./application/queries/get-invoice-specimen.handler.js";
import { GetInvoiceRecapHandler } from "./application/queries/get-invoice-recap.handler.js";
import { GetIssuedInvoiceHandler } from "./application/queries/get-issued-invoice.handler.js";
import { GetMyCompanyInvoiceDocumentHandler } from "./application/queries/get-my-company-invoice-document.handler.js";
import { GetMyCompanyInvoiceHandler } from "./application/queries/get-my-company-invoice.handler.js";
import { ListCompanyInvoicesHandler } from "./application/queries/list-company-invoices.handler.js";
import { ListMyCompanyInvoicesHandler } from "./application/queries/list-my-company-invoices.handler.js";
import { InvoiceDocumentRenderer } from "./application/services/invoice-document-renderer.js";
import { InvoiceNoticeSender } from "./application/services/invoice-notice-sender.js";
import { CompanyInvoicesReader } from "./domain/ports/company-invoices.reader.js";
import { CompanyLabelReader } from "./domain/ports/company-label.reader.js";
import { StoredZipWriter } from "./domain/ports/stored-zip-writer.js";
import { InvoiceFontSource } from "./domain/ports/invoice-font-source.js";
import { InvoiceMailOrigins } from "./domain/ports/invoice-mail-origins.js";
import { InvoiceDownloadLog } from "./domain/ports/invoice-download-log.js";
import { InvoiceDownloadsReader } from "./domain/ports/invoice-downloads.reader.js";
import {
  InvoicePaymentDeclarationLog,
  InvoicePaymentDeclarationsReader,
} from "./domain/ports/invoice-payment-declarations.js";
import { InvoiceRecapReader } from "./domain/ports/invoice-recap.reader.js";
import { InvoicePeriodsReader } from "./domain/ports/invoice-periods.reader.js";
import { InvoiceSettlementFactsReader } from "./domain/ports/invoice-settlement-facts.reader.js";
import { InvoiceTransferSettlementReader } from "./domain/ports/invoice-transfer-settlement.reader.js";
import { InvoiceSiteContactsReader } from "./domain/ports/invoice-site-contacts.reader.js";
import { InvoiceSellerSource } from "./domain/ports/invoice-seller-source.js";
import { InvoiceOrderIdsReader, InvoiceOrderLinks } from "./domain/ports/invoice-order-links.js";
import { FflateStoredZipWriter } from "./infrastructure/fflate-stored-zip-writer.js";
import { PrismaCompanyInvoicesReader } from "./infrastructure/prisma-company-invoices.reader.js";
import { PrismaCompanyLabelReader } from "./infrastructure/prisma-company-label.reader.js";
import { DiskInvoiceFontSource } from "./infrastructure/disk-invoice-font-source.js";
import { PrismaInvoiceDownloadLog } from "./infrastructure/prisma-invoice-download-log.js";
import { PrismaInvoiceDownloadsReader } from "./infrastructure/prisma-invoice-downloads.reader.js";
import {
  PrismaInvoicePaymentDeclarationLog,
  PrismaInvoicePaymentDeclarationsReader,
} from "./infrastructure/prisma-invoice-payment-declarations.js";
import { PrismaInvoiceRecapReader } from "./infrastructure/prisma-invoice-recap.reader.js";
import { PrismaInvoicePeriodsReader } from "./infrastructure/prisma-invoice-periods.reader.js";
import { PrismaInvoiceSettlementFactsReader } from "./infrastructure/prisma-invoice-settlement-facts.reader.js";
import { PaymentInvoiceTransferSettlementReader } from "./infrastructure/payment-invoice-transfer-settlement.reader.js";
import { PrismaInvoiceSiteContactsReader } from "./infrastructure/prisma-invoice-site-contacts.reader.js";
import { PrismaInvoiceSellerSource } from "./infrastructure/prisma-invoice-seller-source.js";
import {
  PrismaInvoiceOrderIdsReader,
  PrismaInvoiceOrderLinks,
} from "./infrastructure/prisma-invoice-order-links.js";

/**
 * Les providers des lots E6 et E3b (plan `facture-emise.md`) :
 * prévenir à l'émission, « Mes factures », l'onglet de la fiche, et le PDF/A-3
 * Factur-X de chaque pièce. À part du module, qui dépassait déjà la taille
 * d'un fichier.
 */
export const ISSUED_INVOICE_PROVIDERS: readonly Provider[] = [
  { provide: CompanyInvoicesReader, useClass: PrismaCompanyInvoicesReader },
  { provide: CompanyLabelReader, useClass: PrismaCompanyLabelReader },
  { provide: StoredZipWriter, useClass: FflateStoredZipWriter },
  { provide: InvoicePeriodsReader, useClass: PrismaInvoicePeriodsReader },
  { provide: InvoiceRecapReader, useClass: PrismaInvoiceRecapReader },
  { provide: InvoiceDownloadLog, useClass: PrismaInvoiceDownloadLog },
  { provide: InvoiceDownloadsReader, useClass: PrismaInvoiceDownloadsReader },
  { provide: InvoicePaymentDeclarationLog, useClass: PrismaInvoicePaymentDeclarationLog },
  {
    provide: InvoicePaymentDeclarationsReader,
    useClass: PrismaInvoicePaymentDeclarationsReader,
  },
  { provide: InvoiceSettlementFactsReader, useClass: PrismaInvoiceSettlementFactsReader },
  {
    provide: InvoiceTransferSettlementReader,
    useClass: PaymentInvoiceTransferSettlementReader,
  },
  { provide: InvoiceSiteContactsReader, useClass: PrismaInvoiceSiteContactsReader },
  // Le vendeur que l'émission compose elle-même (`plan-bloc-invoicing.md`, § 3.1).
  { provide: InvoiceSellerSource, useClass: PrismaInvoiceSellerSource },
  // Le lien d'une pièce à ses commandes, écrit et lu par l'application (§ 3.5).
  { provide: InvoiceOrderLinks, useClass: PrismaInvoiceOrderLinks },
  { provide: InvoiceOrderIdsReader, useClass: PrismaInvoiceOrderIdsReader },
  {
    provide: InvoiceMailOrigins,
    inject: [AppConfig],
    useFactory: (config: AppConfig): InvoiceMailOrigins => ({
      clientBaseUrl: () => config.clientBaseUrl(),
    }),
  },
  { provide: InvoiceFontSource, useClass: DiskInvoiceFontSource },
  InvoiceDocumentRenderer,
  InvoiceNoticeSender,
  SendInvoiceNotice,
  ResendInvoiceNoticeHandler,
  RenderCreditNoteDocument,
  GetIssuedInvoiceDocumentHandler,
  GetMyCompanyInvoiceDocumentHandler,
  // Le zip de « Mes factures » (plan `plan-page-mes-factures.md`, P2).
  ExportMyCompanyInvoicesArchiveHandler,
  ListMyCompanyInvoicesHandler,
  GetMyCompanyInvoiceHandler,
  ListCompanyInvoicesHandler,
  GetIssuedInvoiceHandler,
  // Le récapitulatif mensuel de la comptabilité.
  GetInvoiceRecapHandler,
  RecordInvoiceDownloadHandler,
  DeclareInvoicePaymentHandler,
  ExportInvoiceRecapArchiveHandler,
  // La facture d'EXEMPLE de la planche des documents (2026-10-20).
  GetInvoiceSpecimenHandler,
];
