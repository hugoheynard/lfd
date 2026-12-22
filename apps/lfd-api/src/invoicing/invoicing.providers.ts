import type { Provider } from "@nestjs/common";

import { InvoiceDocuments } from "./channels/documents/invoice-documents.js";
import { InvoiceSettlements } from "./channels/requests/invoice-settlements.js";
import { Invoices } from "./channels/requests/invoices.js";
import { StandaloneCreditNotes } from "./channels/requests/standalone-credit-notes.js";
import { IssuerOpening } from "./channels/requests/issuer-opening.js";
import { SettingsIssuerOpening } from "./issuer/application/settings-issuer-opening.js";
import { GetIssuedInvoiceDocumentHandler } from "./documents/application/queries/get-issued-invoice-document.handler.js";
import { RenderCreditNoteDocument } from "./documents/application/handlers/render-credit-note-document.handler.js";
import { InvoiceDocumentRenderer } from "./documents/application/invoice-document-renderer.js";
import { InvoiceFontSource } from "./documents/domain/ports/invoice-font-source.js";
import { DiskInvoiceFontSource } from "./documents/infrastructure/disk-invoice-font-source.js";
import { DeclareInvoicePaymentHandler } from "./invoice/application/commands/declare-invoice-payment.handler.js";
import { RecordInvoiceDownloadHandler } from "./invoice/application/commands/record-invoice-download.handler.js";
import { InvoiceCardBell } from "./invoice/application/card-link/invoice-card-bell.js";
import { InvoiceCardReading } from "./invoice/application/card-link/invoice-card-reading.js";
import { InvoiceCardRefundOutcomes } from "./invoice/application/card-link/invoice-card-refund-outcomes.js";
import { InvoiceLinkableSubject } from "./invoice/application/card-link/invoice-linkable-subject.js";
import { InvoiceSubjectSettlement } from "./invoice/application/card-link/invoice-subject-settlement.js";
import { InvoiceIssuer } from "./invoice/application/invoice-issuer.js";
import { StandaloneCreditNoteIssuer } from "./invoice/application/standalone-credit-note-issuer.js";
import { CreditableInvoiceReader } from "./invoice/domain/ports/creditable-invoice.reader.js";
import { PrismaCreditableInvoiceReader } from "./invoice/infrastructure/prisma-creditable-invoice.reader.js";
import { InvoiceDownloadLog } from "./invoice/domain/ports/invoice-download-log.js";
import {
  InvoicePaymentDeclarationLog,
  InvoicePaymentDeclarationsReader,
} from "./invoice/domain/ports/invoice-payment-declarations.js";
import { InvoiceSellerSource } from "./invoice/domain/ports/invoice-seller-source.js";
import { InvoiceCardSettlementRepository } from "./invoice/domain/ports/invoice-card-settlement.repository.js";
import { InvoiceLock } from "./invoice/domain/ports/invoice-lock.js";
import { SearchInvoicesHandler } from "./invoice/application/queries/search-invoices.handler.js";
import { InvoiceFinder } from "./invoice/domain/ports/invoice-finder.js";
import { PrismaInvoiceFinder } from "./invoice/infrastructure/prisma-invoice.finder.js";
import { InvoiceReader } from "./invoice/domain/ports/invoice.reader.js";
import { InvoiceRepository } from "./invoice/domain/ports/invoice.repository.js";
import { PrismaInvoiceDownloadLog } from "./invoice/infrastructure/prisma-invoice-download-log.js";
import {
  PrismaInvoicePaymentDeclarationLog,
  PrismaInvoicePaymentDeclarationsReader,
} from "./invoice/infrastructure/prisma-invoice-payment-declarations.js";
import { PrismaInvoiceCardSettlementRepository } from "./invoice/infrastructure/prisma-invoice-card-settlement.repository.js";
import { PrismaInvoiceLock } from "./invoice/infrastructure/prisma-invoice-lock.js";
import { PrismaInvoiceSettlements } from "./invoice/infrastructure/prisma-invoice-settlements.js";
import { PrismaInvoiceSellerSource } from "./invoice/infrastructure/prisma-invoice-seller-source.js";
import { PrismaInvoiceReader } from "./invoice/infrastructure/prisma-invoice.reader.js";
import { PrismaInvoiceRepository } from "./invoice/infrastructure/prisma-invoice.repository.js";
import { SetInvoicePaymentTermsHandler } from "./issuer/application/commands/set-invoice-payment-terms.handler.js";
import { SetInvoicePrefixHandler } from "./issuer/application/commands/set-invoice-prefix.handler.js";
import { GetInvoiceIssuerHandler } from "./issuer/application/queries/get-invoice-issuer.handler.js";
import { SetTransferDueDaysHandler } from "./issuer/application/commands/set-transfer-due-days.handler.js";
import { InvoiceIssuerSettingsRepository } from "./issuer/domain/ports/invoice-issuer-settings.repository.js";
import { PrismaInvoiceIssuerSettingsRepository } from "./issuer/infrastructure/prisma-invoice-issuer-settings.repository.js";
import { InvoiceNumbering } from "./numbering/domain/ports/invoice-numbering.js";
import { PrismaInvoiceNumbering } from "./numbering/infrastructure/prisma-invoice-numbering.js";

/**
 * Les ports du bloc et leurs adaptateurs : l'émetteur, la numérotation, la
 * pièce et son dépôt, le vendeur composé, le rendu et ses polices, le
 * règlement déclaré, les téléchargements.
 */
export const INVOICING_PORTS: readonly Provider[] = [
  { provide: InvoiceIssuerSettingsRepository, useClass: PrismaInvoiceIssuerSettingsRepository },
  { provide: InvoiceNumbering, useClass: PrismaInvoiceNumbering },
  { provide: InvoiceRepository, useClass: PrismaInvoiceRepository },
  { provide: InvoiceReader, useClass: PrismaInvoiceReader },
  { provide: InvoiceFinder, useClass: PrismaInvoiceFinder },
  { provide: CreditableInvoiceReader, useClass: PrismaCreditableInvoiceReader },
  { provide: InvoiceSellerSource, useClass: PrismaInvoiceSellerSource },
  { provide: InvoiceFontSource, useClass: DiskInvoiceFontSource },
  { provide: InvoiceDownloadLog, useClass: PrismaInvoiceDownloadLog },
  { provide: InvoicePaymentDeclarationLog, useClass: PrismaInvoicePaymentDeclarationLog },
  {
    provide: InvoicePaymentDeclarationsReader,
    useClass: PrismaInvoicePaymentDeclarationsReader,
  },
  { provide: InvoiceLock, useClass: PrismaInvoiceLock },
  { provide: InvoiceCardSettlementRepository, useClass: PrismaInvoiceCardSettlementRepository },
];

/** L'émission et le rendu, puis les gestes du bloc et la lecture de son PDF. */
export const INVOICING_HANDLERS: readonly Provider[] = [
  InvoiceIssuer,
  StandaloneCreditNoteIssuer,
  InvoiceDocumentRenderer,
  SetInvoicePrefixHandler,
  SetInvoicePaymentTermsHandler,
  SetTransferDueDaysHandler,
  DeclareInvoicePaymentHandler,
  RecordInvoiceDownloadHandler,
  RenderCreditNoteDocument,
  GetIssuedInvoiceDocumentHandler,
  SearchInvoicesHandler,
  GetInvoiceIssuerHandler,
];

/**
 * **La facture, sujet du bloc `payment`** (`plan-facture-payee-par-lien.md`,
 * § 4.2) : les deux implémenteurs du canal des sujets, exportés pour que la
 * racine de composition les range (`appBootstrap/wiring/payment/card-payment-feed.module.ts`,
 * `appBootstrap/wiring/payment/pay-link-feed.module.ts`), et ce qu'ils composent.
 */
export const INVOICING_CARD_SUBJECT: readonly Provider[] = [
  InvoiceCardReading,
  InvoiceCardBell,
  InvoiceCardRefundOutcomes,
  InvoiceLinkableSubject,
  InvoiceSubjectSettlement,
];

/**
 * **Ce que le canal publie en ports** — chacun résolu par le bloc, et le seul
 * que les applications injectent : les demandes (`Invoices`,
 * `StandaloneCreditNotes`, `IssuerOpening`, `InvoiceSettlements`), le PDF d'une pièce (`InvoiceDocuments`), les déclarations de règlement, et les polices
 * que la planche d'un devis partage avec la facture.
 */
export const INVOICING_CHANNEL_PORTS: readonly Provider[] = [
  { provide: Invoices, useExisting: InvoiceIssuer },
  { provide: StandaloneCreditNotes, useExisting: StandaloneCreditNoteIssuer },
  { provide: IssuerOpening, useClass: SettingsIssuerOpening },
  { provide: InvoiceDocuments, useExisting: InvoiceDocumentRenderer },
  { provide: InvoiceSettlements, useClass: PrismaInvoiceSettlements },
];

/**
 * Les jetons que le module exporte : les ports du canal, ceux qu'il relaie, et
 * les deux implémenteurs du sujet `invoice` que seule la racine range.
 */
export const INVOICING_CHANNEL_EXPORTS = [
  Invoices,
  StandaloneCreditNotes,
  InvoiceSettlements,
  IssuerOpening,
  InvoiceDocuments,
  InvoiceFontSource,
  InvoicePaymentDeclarationsReader,
  InvoiceLinkableSubject,
  InvoiceSubjectSettlement,
];
