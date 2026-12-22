import { Global, Module } from "@nestjs/common";

import { AccountingModule } from "../../../lafoliecoffee/accounting/accounting.module.js";
import { PortfolioBillingReadiness } from "../../../lafoliecoffee/accounting/application/services/portfolio-billing-readiness.js";
import { CustomerBillingReadinessReader } from "../../../lafoliecoffee/accounting/domain/ports/customer-billing-readiness.reader.js";
import { DeliveryAvailabilityModule } from "../../../lafoliecoffee/delivery-availability/delivery-availability.module.js";
import { CompanyOrderActivityReader } from "../../../lafoliecoffee/orders/domain/ports/company-order-activity.reader.js";
import { PrismaCompanyOrderActivityReader } from "../../../lafoliecoffee/orders/infrastructure/prisma-company-order-activity.reader.js";

/**
 * **Ce que l'export des comptes clients demande aux autres contextes** : ce que
 * chaque société a commandé, si elle est facturable, et l'horaire de livraison
 * par défaut.
 *
 * `@Global` parce que les commandes, la comptabilité et le réglage de livraison importent déjà
 * `AccountModule` : le compte ne peut pas les importer en retour sans cycle
 * (même figure que `CompanyHasOrdersModule`).
 */
@Global()
@Module({
  imports: [AccountingModule, DeliveryAvailabilityModule],
  providers: [
    { provide: CustomerBillingReadinessReader, useExisting: PortfolioBillingReadiness },
    { provide: CompanyOrderActivityReader, useClass: PrismaCompanyOrderActivityReader },
  ],
  exports: [CustomerBillingReadinessReader, CompanyOrderActivityReader, DeliveryAvailabilityModule],
})
export class CustomersExportModule {}
