import { Global, Module } from "@nestjs/common";

import {
  BlockCardAccountsOfEntity,
  BlockPaymentMethodsOfEntity,
} from "../../../payment/card/application/entity-payment-readings.js";
import {
  CardAccountsOfEntity,
  PaymentMethodsOfEntity,
} from "../../../payment/channels/requests/index.js";

/**
 * **Ce que l'encaissement sait répondre d'une société, relié**
 * (`documentation/folie-event/plan-e4.md`, § 6) : les comptes de carte prêts
 * et les moyens de paiement. `payment` déclare et implémente ; la racine les
 * pose sous leurs jetons, que `folie-event` lira par `payment/channels/`.
 *
 * `@Global` : les deux lectures dépendent de jetons globaux (`CardProviders`,
 * `CreditorAccountOf`), et leurs lecteurs vivent dans un autre bloc.
 */
@Global()
@Module({
  providers: [
    { provide: CardAccountsOfEntity, useClass: BlockCardAccountsOfEntity },
    { provide: PaymentMethodsOfEntity, useClass: BlockPaymentMethodsOfEntity },
  ],
  exports: [CardAccountsOfEntity, PaymentMethodsOfEntity],
})
export class PaymentEntityReadingsModule {}
