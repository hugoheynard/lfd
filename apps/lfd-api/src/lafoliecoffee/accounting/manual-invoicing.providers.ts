import type { Provider, Type } from "@nestjs/common";

import { CreditManualInvoiceHandler } from "./manual-invoicing/application/commands/credit-manual-invoice.handler.js";
import { IssueManualInvoiceHandler } from "./manual-invoicing/application/commands/issue-manual-invoice.handler.js";
import { ManualInvoiceBuyers } from "./manual-invoicing/application/manual-invoice-buyers.js";
import { ManualInvoiceTerms } from "./manual-invoicing/application/manual-invoice-terms.js";
import { AdminManualInvoicesController } from "./manual-invoicing/http/admin-manual-invoices.controller.js";

import {
  AccountingActivitiesReader,
  AccountingActivityRepository,
} from "./manual-invoicing/domain/ports/accounting-activity.repository.js";
import {
  ManualInvoiceActivitiesReader,
  ManualInvoiceActivityRecorder,
} from "./manual-invoicing/domain/ports/manual-invoice-activities.js";
import {
  ManualInvoiceArticleRepository,
  ManualInvoiceArticlesReader,
} from "./manual-invoicing/domain/ports/manual-invoice-article.repository.js";
import {
  ManualInvoiceSettingsReader,
  ManualInvoiceSettingsRepository,
} from "./manual-invoicing/domain/ports/manual-invoice-settings.repository.js";
import {
  OneOffBuyerRepository,
  OneOffBuyersReader,
} from "./manual-invoicing/domain/ports/one-off-buyer.repository.js";
import {
  PrismaAccountingActivitiesReader,
  PrismaAccountingActivityRepository,
} from "./manual-invoicing/infrastructure/prisma-accounting-activity.repository.js";
import {
  PrismaManualInvoiceActivitiesReader,
  PrismaManualInvoiceActivityRecorder,
} from "./manual-invoicing/infrastructure/prisma-manual-invoice-activities.js";
import {
  PrismaManualInvoiceArticleRepository,
  PrismaManualInvoiceArticlesReader,
} from "./manual-invoicing/infrastructure/prisma-manual-invoice-article.repository.js";
import {
  PrismaManualInvoiceSettingsReader,
  PrismaManualInvoiceSettingsRepository,
} from "./manual-invoicing/infrastructure/prisma-manual-invoice-settings.repository.js";
import {
  PrismaOneOffBuyerRepository,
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
  { provide: OneOffBuyerRepository, useClass: PrismaOneOffBuyerRepository },
  { provide: OneOffBuyersReader, useClass: PrismaOneOffBuyersReader },
  { provide: ManualInvoiceActivityRecorder, useClass: PrismaManualInvoiceActivityRecorder },
  { provide: ManualInvoiceActivitiesReader, useClass: PrismaManualInvoiceActivitiesReader },
  { provide: ManualInvoiceSettingsReader, useClass: PrismaManualInvoiceSettingsReader },
  { provide: ManualInvoiceSettingsRepository, useClass: PrismaManualInvoiceSettingsRepository },
  ManualInvoiceBuyers,
  ManualInvoiceTerms,
  IssueManualInvoiceHandler,
  CreditManualInvoiceHandler,
];

/** L'émission et l'avoir par le staff. */
export const MANUAL_INVOICING_CONTROLLERS: readonly Type[] = [AdminManualInvoicesController];
