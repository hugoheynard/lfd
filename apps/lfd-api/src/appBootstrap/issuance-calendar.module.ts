import { Global, Module } from "@nestjs/common";

import { IssuanceCalendar } from "../invoicing/channels/calendar/index.js";
import { CommerceIssuanceCalendar } from "../lafoliecoffee/accounting/application/commerce-issuance-calendar.js";
import { BillingModeDatesReader } from "../lafoliecoffee/accounting/domain/ports/billing-mode-dates.reader.js";
import { InvoiceIssuersReader } from "../lafoliecoffee/accounting/domain/ports/invoice-issuers.reader.js";
import { PayerBillingModesReader } from "../lafoliecoffee/accounting/domain/ports/payer-billing-modes.reader.js";
import { PrismaBillingModeDatesReader } from "../lafoliecoffee/accounting/infrastructure/prisma-billing-mode-dates.reader.js";
import { PrismaInvoiceIssuersReader } from "../lafoliecoffee/accounting/infrastructure/prisma-invoice-issuers.reader.js";
import { PrismaPayerBillingModesReader } from "../lafoliecoffee/accounting/infrastructure/prisma-payer-billing-modes.reader.js";

/**
 * **La facture demande au commerce quand il émet** (`plan-conversion-au-back-office.md`,
 * § 5). Le bloc `invoicing` déclare `IssuanceCalendar`, le commerce
 * l'implémente sur ses clôtures réglées ; la liaison vit ici pour que ni
 * l'un ni l'autre ne câble l'autre — la figure de `production/channels/commerce/`.
 *
 * Les trois lecteurs du commerce sont **redéclarés localement**, non
 * exportés, au lieu d'importer `AccountingModule` (qui ne les exporte pas) :
 * des adaptateurs sans état, deux instances ne divergent pas. Le seul jeton
 * exporté est celui du canal.
 */
@Global()
@Module({
  providers: [
    { provide: InvoiceIssuersReader, useClass: PrismaInvoiceIssuersReader },
    { provide: BillingModeDatesReader, useClass: PrismaBillingModeDatesReader },
    { provide: PayerBillingModesReader, useClass: PrismaPayerBillingModesReader },
    { provide: IssuanceCalendar, useClass: CommerceIssuanceCalendar },
  ],
  exports: [IssuanceCalendar],
})
export class IssuanceCalendarModule {}
