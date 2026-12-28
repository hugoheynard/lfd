import { Global, Module } from "@nestjs/common";

import { FolieEventOrderSettlement } from "../../../folie-event/ticketing/purchase/application/folie-event-order-settlement.js";
import { FolieEventTicketingModule } from "../../../folie-event/ticketing/ticketing.module.js";
import { InvoiceSubjectSettlement } from "../../../invoicing/invoice/application/card-link/invoice-subject-settlement.js";
import { INVOICE_PAYMENT_SUBJECT } from "../../../invoicing/invoice/domain/entities/invoice.types.js";
import { OrdersModule } from "../../../lafoliecoffee/orders/orders.module.js";
import { FreeChargeSettlement } from "../../../lafoliecoffee/payments/application/free-charge/free-charge-settlement.js";
import { FREE_CHARGE_SUBJECT_TYPE } from "../../../lafoliecoffee/payments/application/free-charge/free-charge-subject.js";
import { PaymentsModule } from "../../../lafoliecoffee/payments/payments.module.js";
import { OrderSubjectSettlement } from "../../../lafoliecoffee/orders/application/services/order-subject-settlement.js";
import { ORDER_CARD_SUBJECT_TYPE } from "../../../lafoliecoffee/orders/application/services/order-card-subject.js";
import { PayLinkTestSettlement } from "../../../payment/link/test/application/pay-link-test-settlement.js";
import { PAY_LINK_TEST_SUBJECT_TYPE } from "../../../payment/link/test/domain/pay-link-test-subject.js";
import { PayLinkTestModule } from "../../../payment/link/test/pay-link-test.module.js";
import {
  RegisteredSubjectSettlements,
  SubjectSettlements,
} from "../../../payment/channels/subjects/index.js";
import {
  CardAccountDefaults,
  DeclaredCardAccountDefaults,
} from "../../../platform/config/card-accounts.js";

/**
 * **Le fil de l'encaissement par carte, relié** (plan
 * `documentation/payment/le-bloc-payment.md`, lot P0.c2) — la figure de `ProductionFeedModule` : le bloc
 * `card-payment` DÉCLARE ce dont il a besoin, et la racine de composition le
 * relie, seule à connaître les deux côtés.
 *
 * Deux jetons :
 *
 * - `CardAccountDefaults` — **la seule ligne du dépôt qui connaisse à la fois
 *   un type de sujet et un compte** : `order → lfc-stripe`, `free_charge →
 *   lfc-stripe` (la demande de paiement libre), `payment_test → lfc-stripe`
 *   (l'essai du paiement par lien), `invoice → lfc-stripe` (la facture à
 *   payer par carte, par son lien). Un bloc métier
 *   ne nomme jamais un compte (§3.2), et `card-payment` ne sait pas ce
 *   qu'est une commande ;
 * - `SubjectSettlements` — les implémenteurs du canal retour, un par type de
 *   sujet : `order` (l'instance d'`OrdersModule`), `free_charge` (celle de
 *   `PaymentsModule`), `payment_test` (celle de `PayLinkTestModule`, le
 *   seul sujet que le bloc `payment` possède), `invoice` (celle du bloc
 *   `invoicing`, global) et `folie_event_order` (celle de la billetterie de
 *   Folie Event). Ce dernier n'a PAS de compte par défaut : une commande Folie
 *   Event nomme toujours le compte de son événement (`folie-event/plan-e4.md`, § 7).
 *
 * `@Global` pour la raison du fil du fournil : le consommateur est
 * `payment/`, qui ne peut pas importer le commerce.
 */
@Global()
@Module({
  imports: [OrdersModule, PaymentsModule, PayLinkTestModule, FolieEventTicketingModule],
  providers: [
    {
      provide: CardAccountDefaults,
      useValue: new DeclaredCardAccountDefaults({
        [ORDER_CARD_SUBJECT_TYPE]: "lfc-stripe",
        [FREE_CHARGE_SUBJECT_TYPE]: "lfc-stripe",
        [PAY_LINK_TEST_SUBJECT_TYPE]: "lfc-stripe",
        [INVOICE_PAYMENT_SUBJECT]: "lfc-stripe",
      }),
    },
    {
      provide: SubjectSettlements,
      useFactory: (
        order: OrderSubjectSettlement,
        freeCharge: FreeChargeSettlement,
        test: PayLinkTestSettlement,
        invoice: InvoiceSubjectSettlement,
        folieEvent: FolieEventOrderSettlement,
      ): SubjectSettlements =>
        new RegisteredSubjectSettlements([order, freeCharge, test, invoice, folieEvent]),
      inject: [
        OrderSubjectSettlement,
        FreeChargeSettlement,
        PayLinkTestSettlement,
        InvoiceSubjectSettlement,
        FolieEventOrderSettlement,
      ],
    },
  ],
  exports: [CardAccountDefaults, SubjectSettlements],
})
export class CardPaymentFeedModule {}
