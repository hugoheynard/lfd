import { Global, Module } from "@nestjs/common";

import { AccountPaymentOpening } from "../../../lafoliecoffee/account/domain/ports/account-payment-opening.js";
import { AccountingModule } from "../../../lafoliecoffee/accounting/accounting.module.js";
import { AccountPaymentOpener } from "../../../lafoliecoffee/accounting/application/account-payment-opener.js";

/**
 * **Accorder le paiement au compte pose le moyen du client** chez chaque entité
 * émettrice en service. `account` déclare le port, la comptabilité l'implémente
 * avec ses moyens d'encaissement ; la liaison vit ici pour qu'`account`
 * n'importe rien de la comptabilité.
 */
@Global()
@Module({
  imports: [AccountingModule],
  providers: [{ provide: AccountPaymentOpening, useExisting: AccountPaymentOpener }],
  exports: [AccountPaymentOpening],
})
export class AccountPaymentOpeningModule {}
