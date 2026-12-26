import type { Provider } from "@nestjs/common";

import { ExpectedInvoicePeriodReader } from "../orders/domain/ports/expected-invoice-period.reader.js";
import { BillingModeDatesReader } from "./domain/ports/billing-mode-dates.reader.js";
import { BillingFollowsReader } from "./domain/ports/monthly-invoicing.reader.js";
import { PayerBillingModesReader } from "./domain/ports/payer-billing-modes.reader.js";
import { PrismaBillingModeDatesReader } from "./infrastructure/prisma-billing-mode-dates.reader.js";
import { PrismaExpectedInvoicePeriodReader } from "./infrastructure/prisma-expected-invoice-period.reader.js";
import { PrismaMonthlyInvoicingReader } from "./infrastructure/prisma-monthly-invoicing.reader.js";
import { PrismaPayerBillingModesReader } from "./infrastructure/prisma-payer-billing-modes.reader.js";

/**
 * La période prévue de la facture d'une commande, que la commande lit par son
 * port. Fournie entière au module qui relie les deux contextes
 * (`appBootstrap/wiring/lafoliecoffee/account-order-engagement.module.ts`) :
 * ses trois lecteurs y sont des adaptateurs sans état, que la comptabilité
 * garde pour elle.
 */
export const EXPECTED_INVOICE_PERIOD_PROVIDERS: readonly Provider[] = [
  { provide: ExpectedInvoicePeriodReader, useClass: PrismaExpectedInvoicePeriodReader },
  { provide: BillingModeDatesReader, useClass: PrismaBillingModeDatesReader },
  { provide: PayerBillingModesReader, useClass: PrismaPayerBillingModesReader },
  { provide: BillingFollowsReader, useClass: PrismaMonthlyInvoicingReader },
];
