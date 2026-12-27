import { Global, Module } from "@nestjs/common";

import { PrismaSeparateInvoiceChoicePolicy } from "../../../lafoliecoffee/account/infrastructure/prisma-separate-invoice-choice-policy.js";
import { SeparateInvoiceChoicePolicy } from "../../../lafoliecoffee/orders/domain/ports/separate-invoice-choice-policy.js";

/**
 * **La passation lit si le payeur peut demander une facture à part**
 * (`plan-facturer-une-commande-a-part.md`, § 4.5). La commande déclare le port,
 * le compte client l'implémente sur son réglage ; la liaison vit ici pour que
 * ni l'un ni l'autre ne câble l'autre.
 *
 * `@Global` comme `ExternalOrderNumberPolicyModule` : le consommateur est
 * `orders`, et le câblage ne vit dans aucun des deux modules.
 */
@Global()
@Module({
  providers: [
    { provide: SeparateInvoiceChoicePolicy, useClass: PrismaSeparateInvoiceChoicePolicy },
  ],
  exports: [SeparateInvoiceChoicePolicy],
})
export class SeparateInvoiceChoicePolicyModule {}
