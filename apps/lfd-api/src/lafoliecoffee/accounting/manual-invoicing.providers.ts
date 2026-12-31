import { InvoiceCollectionStandingReader } from "./domain/ports/invoice-collection-standing.reader.js";
import { PrismaInvoiceCollectionStandingReader } from "./infrastructure/prisma-invoice-collection-standing.reader.js";
import { ManualDirectDebit } from "./manual-invoicing/application/manual-direct-debit.js";
import { GetManualOnAccountTermsHandler } from "./manual-invoicing/application/queries/get-manual-on-account-terms.handler.js";
import type { Provider, Type } from "@nestjs/common";

import { AddActivityAccountHandler } from "./manual-invoicing/application/commands/add-activity-account.handler.js";
import { ArchiveManualInvoiceArticleHandler } from "./manual-invoicing/application/commands/archive-manual-invoice-article.handler.js";
import { ClassifyManualInvoiceHandler } from "./manual-invoicing/application/commands/classify-manual-invoice.handler.js";
import { CreateAccountingActivityHandler } from "./manual-invoicing/application/commands/create-accounting-activity.handler.js";
import { CreateManualInvoiceArticleHandler } from "./manual-invoicing/application/commands/create-manual-invoice-article.handler.js";
import { CreditManualInvoiceHandler } from "./manual-invoicing/application/commands/credit-manual-invoice.handler.js";
import { IssueManualInvoiceHandler } from "./manual-invoicing/application/commands/issue-manual-invoice.handler.js";
import { RestoreManualInvoiceArticleHandler } from "./manual-invoicing/application/commands/restore-manual-invoice-article.handler.js";
import { ReviseManualInvoiceArticleHandler } from "./manual-invoicing/application/commands/revise-manual-invoice-article.handler.js";
import { SaveManualInvoiceSettingsHandler } from "./manual-invoicing/application/commands/save-manual-invoice-settings.handler.js";
import { SendManualInvoiceNoticeHandler } from "./manual-invoicing/application/commands/send-manual-invoice-notice.handler.js";
import { ManualCreditNoteNotice } from "./manual-invoicing/application/manual-credit-note-notice.js";
import { ManualInvoiceNoticeStatus } from "./manual-invoicing/application/manual-invoice-notice-status.js";
import { GetManualInvoiceDocumentHandler } from "./manual-invoicing/application/queries/get-manual-invoice-document.handler.js";
import { PriceBillableArticlesHandler } from "./manual-invoicing/application/queries/price-billable-articles.handler.js";
import { SearchBillableArticlesHandler } from "./manual-invoicing/application/queries/search-billable-articles.handler.js";
import { BillableBuyers } from "./manual-invoicing/application/billable-buyers.js";
import { AdminBillableArticlesController } from "./manual-invoicing/http/admin-billable-articles.controller.js";
import { BillableArticles } from "./manual-invoicing/domain/ports/billable-articles.js";
import { FolieCoffeeBillableArticles } from "./manual-invoicing/infrastructure/folie-coffee-billable-articles.js";
import { ManualInvoiceBuyers } from "./manual-invoicing/application/manual-invoice-buyers.js";
import { ManualInvoiceEmission } from "./manual-invoicing/application/manual-invoice-emission.js";
import { ManualInvoicePreparation } from "./manual-invoicing/application/manual-invoice-preparation.js";
import { ManualInvoiceTerms } from "./manual-invoicing/application/manual-invoice-terms.js";
import { GetManualInvoiceSettingsHandler } from "./manual-invoicing/application/queries/get-manual-invoice-settings.handler.js";
import { GetManualInvoiceHandler } from "./manual-invoicing/application/queries/get-manual-invoice.handler.js";
import { ListAccountingActivitiesHandler } from "./manual-invoicing/application/queries/list-accounting-activities.handler.js";
import { ListManualInvoiceArticlesHandler } from "./manual-invoicing/application/queries/list-manual-invoice-articles.handler.js";
import { ListManualInvoicesHandler } from "./manual-invoicing/application/queries/list-manual-invoices.handler.js";
import { PreviewManualInvoiceHandler } from "./manual-invoicing/application/queries/preview-manual-invoice.handler.js";
import { SearchOneOffBuyersHandler } from "./manual-invoicing/application/queries/search-one-off-buyers.handler.js";
import { AdminAccountingActivitiesController } from "./manual-invoicing/http/admin-accounting-activities.controller.js";
import { AdminManualInvoiceArticlesController } from "./manual-invoicing/http/admin-manual-invoice-articles.controller.js";
import { AdminManualInvoiceSettingsController } from "./manual-invoicing/http/admin-manual-invoice-settings.controller.js";
import { AdminManualInvoicesController } from "./manual-invoicing/http/admin-manual-invoices.controller.js";
import { AdminOneOffBuyersController } from "./manual-invoicing/http/admin-one-off-buyers.controller.js";

import {
  AccountingActivitiesReader,
  AccountingActivityRepository,
} from "./manual-invoicing/domain/ports/accounting-activity.repository.js";
import {
  ManualInvoiceActivitiesReader,
  ManualInvoiceActivityRecorder,
  ManualInvoicePieces,
  ManualInvoiceReclassifier,
} from "./manual-invoicing/domain/ports/manual-invoice-activities.js";
import {
  ManualInvoiceArticleList,
  ManualInvoiceArticleRepository,
  ManualInvoiceArticlesReader,
} from "./manual-invoicing/domain/ports/manual-invoice-article.repository.js";
import {
  ManualInvoiceSettingsReader,
  ManualInvoiceSettingsRepository,
} from "./manual-invoicing/domain/ports/manual-invoice-settings.repository.js";
import {
  OneOffBuyerRepository,
  OneOffBuyerSearch,
  OneOffBuyersReader,
} from "./manual-invoicing/domain/ports/one-off-buyer.repository.js";
import {
  PrismaAccountingActivitiesReader,
  PrismaAccountingActivityRepository,
} from "./manual-invoicing/infrastructure/prisma-accounting-activity.repository.js";
import {
  PrismaManualInvoiceActivitiesReader,
  PrismaManualInvoiceActivityRecorder,
  PrismaManualInvoicePieces,
  PrismaManualInvoiceReclassifier,
} from "./manual-invoicing/infrastructure/prisma-manual-invoice-activities.js";
import {
  PrismaManualInvoiceArticleList,
  PrismaManualInvoiceArticleRepository,
  PrismaManualInvoiceArticlesReader,
} from "./manual-invoicing/infrastructure/prisma-manual-invoice-article.repository.js";
import {
  PrismaManualInvoiceSettingsReader,
  PrismaManualInvoiceSettingsRepository,
} from "./manual-invoicing/infrastructure/prisma-manual-invoice-settings.repository.js";
import {
  PrismaOneOffBuyerRepository,
  PrismaOneOffBuyerSearch,
  PrismaOneOffBuyersReader,
} from "./manual-invoicing/infrastructure/prisma-one-off-buyer.repository.js";

/**
 * Le référentiel de la facture libre (`plan-facture-libre.md`, § 2.8) :
 * activités et leurs comptes datés, articles, acheteurs ponctuels, activité
 * des pièces, réglages par société. Lecture et écriture, deux ports chacun.
 */
export const MANUAL_INVOICING_PROVIDERS: readonly Provider[] = [
  { provide: AccountingActivityRepository, useClass: PrismaAccountingActivityRepository },
  { provide: AccountingActivitiesReader, useClass: PrismaAccountingActivitiesReader },
  { provide: ManualInvoiceArticleRepository, useClass: PrismaManualInvoiceArticleRepository },
  { provide: ManualInvoiceArticlesReader, useClass: PrismaManualInvoiceArticlesReader },
  { provide: ManualInvoiceArticleList, useClass: PrismaManualInvoiceArticleList },
  { provide: OneOffBuyerRepository, useClass: PrismaOneOffBuyerRepository },
  { provide: OneOffBuyersReader, useClass: PrismaOneOffBuyersReader },
  { provide: OneOffBuyerSearch, useClass: PrismaOneOffBuyerSearch },
  { provide: ManualInvoiceActivityRecorder, useClass: PrismaManualInvoiceActivityRecorder },
  { provide: ManualInvoiceActivitiesReader, useClass: PrismaManualInvoiceActivitiesReader },
  { provide: ManualInvoicePieces, useClass: PrismaManualInvoicePieces },
  { provide: ManualInvoiceReclassifier, useClass: PrismaManualInvoiceReclassifier },
  { provide: ManualInvoiceSettingsReader, useClass: PrismaManualInvoiceSettingsReader },
  { provide: ManualInvoiceSettingsRepository, useClass: PrismaManualInvoiceSettingsRepository },
  { provide: BillableArticles, useClass: FolieCoffeeBillableArticles },
  BillableBuyers,
  SearchBillableArticlesHandler,
  PriceBillableArticlesHandler,
  ManualInvoiceBuyers,
  ManualInvoiceTerms,
  ManualDirectDebit,
  GetManualOnAccountTermsHandler,
  { provide: InvoiceCollectionStandingReader, useClass: PrismaInvoiceCollectionStandingReader },
  ManualInvoicePreparation,
  ManualInvoiceEmission,
  ManualInvoiceNoticeStatus,
  ManualCreditNoteNotice,
  IssueManualInvoiceHandler,
  SendManualInvoiceNoticeHandler,
  GetManualInvoiceDocumentHandler,
  CreditManualInvoiceHandler,
  ClassifyManualInvoiceHandler,
  PreviewManualInvoiceHandler,
  ListManualInvoicesHandler,
  GetManualInvoiceHandler,
  SearchOneOffBuyersHandler,
  CreateAccountingActivityHandler,
  AddActivityAccountHandler,
  ListAccountingActivitiesHandler,
  CreateManualInvoiceArticleHandler,
  ReviseManualInvoiceArticleHandler,
  ArchiveManualInvoiceArticleHandler,
  RestoreManualInvoiceArticleHandler,
  ListManualInvoiceArticlesHandler,
  SaveManualInvoiceSettingsHandler,
  GetManualInvoiceSettingsHandler,
];

/** L'émission, l'avoir, la liste et l'aperçu ; le référentiel et les réglages. */
export const MANUAL_INVOICING_CONTROLLERS: readonly Type[] = [
  AdminManualInvoicesController,
  AdminBillableArticlesController,
  AdminOneOffBuyersController,
  AdminAccountingActivitiesController,
  AdminManualInvoiceArticlesController,
  AdminManualInvoiceSettingsController,
];
