import { Global, Module } from "@nestjs/common";

import { AccountingModule } from "../../../lafoliecoffee/accounting/accounting.module.js";
import { AccountOrderEngaging } from "../../../lafoliecoffee/accounting/application/services/account-order-engaging.js";
import { AccountOrderRevaluing } from "../../../lafoliecoffee/accounting/application/services/account-order-revaluing.js";
import { AccountOrderSettling } from "../../../lafoliecoffee/accounting/application/services/account-order-settling.js";
import { EXPECTED_INVOICE_PERIOD_PROVIDERS } from "../../../lafoliecoffee/accounting/expected-invoice-period.providers.js";
import { PrismaClientRetailSaleReader } from "../../../lafoliecoffee/accounting/retail-sales/infrastructure/prisma-client-retail-sale.reader.js";
import { PrismaOrderRetailSaleReader } from "../../../lafoliecoffee/accounting/retail-sales/infrastructure/prisma-order-retail-sale.reader.js";
import {
  AccountOrderEngagement,
  AccountOrderEngagementReader,
} from "../../../lafoliecoffee/orders/domain/ports/account-order-engagement.js";
import { AccountOrderRevaluation } from "../../../lafoliecoffee/orders/domain/ports/account-order-revaluation.js";
import { AccountOrderSettlement } from "../../../lafoliecoffee/orders/domain/ports/account-order-settlement.js";
import { ClientOrderReceiptReader } from "../../../lafoliecoffee/orders/domain/ports/client-order-receipt.reader.js";
import { ExpectedInvoicePeriodReader } from "../../../lafoliecoffee/orders/domain/ports/expected-invoice-period.reader.js";
import { OrderRetailSaleReader } from "../../../lafoliecoffee/orders/domain/ports/order-retail-sale.reader.js";

/**
 * Le fil qui relie **l'annulation d'une commande au compte à la
 * comptabilité** (doc `documentation/commandes/annulation/annulation-par-le-staff.md`,
 * lot C5, C5.4 et C5.5).
 *
 * La commande déclare ce dont elle a besoin — lire ce que la comptabilité a
 * engagé, puis fermer la ligne d'encaissement — et la comptabilité y répond,
 * parce qu'elle possède `order_collection`. Deux tokens pour un seul
 * adaptateur (ISP) : l'aperçu du détail ne reçoit que la lecture.
 *
 * Depuis le 2026-10-23, un troisième token pour un second adaptateur : la
 * modification d'une commande au compte recale le montant de sa ligne
 * d'encaissement (`documentation/commandes/modification/modifier-une-commande.md`, § 2.6 « L'argent au compte »).
 *
 * Depuis le 2026-10-25, un quatrième : le solde d'une commande recale sa
 * ligne d'encaissement encore `due` sur le montant facturable (plan E6c2).
 *
 * Un cinquième dit si la commande d'un particulier a sa vente enregistrée :
 * son solde est alors gelé. Un sixième dit au client si sa commande a un reçu.
 * Un septième dit à l'équipe la période de la facture qui prendra la commande.
 *
 * `@Global` pour la même raison que `LoyaltyVoucherModule` : le consommateur
 * est `orders`, et le câblage ne vit dans aucun des deux modules.
 *
 * ⚠️ `lint:context-boundaries` ne regarde pas l'intérieur de `b2b` : cette
 * frontière tient par discipline, pas par la porte.
 */
@Global()
@Module({
  imports: [AccountingModule],
  providers: [
    { provide: AccountOrderEngagement, useExisting: AccountOrderEngaging },
    { provide: AccountOrderEngagementReader, useExisting: AccountOrderEngaging },
    { provide: AccountOrderRevaluation, useExisting: AccountOrderRevaluing },
    { provide: AccountOrderSettlement, useExisting: AccountOrderSettling },
    { provide: OrderRetailSaleReader, useExisting: PrismaOrderRetailSaleReader },
    { provide: ClientOrderReceiptReader, useExisting: PrismaClientRetailSaleReader },
    ...EXPECTED_INVOICE_PERIOD_PROVIDERS,
  ],
  exports: [
    AccountOrderEngagement,
    AccountOrderEngagementReader,
    AccountOrderRevaluation,
    AccountOrderSettlement,
    OrderRetailSaleReader,
    ClientOrderReceiptReader,
    ExpectedInvoicePeriodReader,
  ],
})
export class AccountOrderEngagementModule {}
