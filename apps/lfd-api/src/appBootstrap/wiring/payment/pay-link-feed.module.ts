import { Global, Module } from "@nestjs/common";

import { InvoiceLinkableSubject } from "../../../invoicing/invoice/application/card-link/invoice-linkable-subject.js";
import { FreeChargeLinkable } from "../../../lafoliecoffee/payments/application/free-charge/free-charge-linkable.js";
import { PaymentsModule } from "../../../lafoliecoffee/payments/payments.module.js";
import { PayLinkTestLinkable } from "../../../payment/link/test/application/pay-link-test-linkable.js";
import { PayLinkTestModule } from "../../../payment/link/test/pay-link-test.module.js";
import {
  LinkableSubjects,
  RegisteredLinkableSubjects,
} from "../../../payment/channels/subjects/index.js";

/**
 * **Le fil des liens de paiement, relié** (doc
 * `documentation/payment/les-liens-de-paiement.md`) — la figure de `CardPaymentFeedModule` : `payment` DÉCLARE
 * `LinkableSubjects`, la racine de composition y range les implémenteurs.
 *
 * Trois implémenteurs : la demande de paiement libre (`free_charge`,
 * `PaymentsModule`), l'essai du bloc lui-même (`payment_test`,
 * `PayLinkTestModule`) et la facture à payer par carte (`invoice`, le bloc
 * `invoicing`, global). Un type absent d'ici est refusé par `PayLinks.open`,
 * qui le dit.
 */
@Global()
@Module({
  imports: [PaymentsModule, PayLinkTestModule],
  providers: [
    {
      provide: LinkableSubjects,
      useFactory: (
        freeCharge: FreeChargeLinkable,
        test: PayLinkTestLinkable,
        invoice: InvoiceLinkableSubject,
      ): LinkableSubjects => new RegisteredLinkableSubjects([freeCharge, test, invoice]),
      inject: [FreeChargeLinkable, PayLinkTestLinkable, InvoiceLinkableSubject],
    },
  ],
  exports: [LinkableSubjects],
})
export class PayLinkFeedModule {}
