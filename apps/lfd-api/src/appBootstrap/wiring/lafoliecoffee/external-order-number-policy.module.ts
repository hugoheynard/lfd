import { Global, Module } from "@nestjs/common";

import { PrismaExternalOrderNumberPolicy } from "../../../lafoliecoffee/account/infrastructure/prisma-external-order-number-policy.js";
import { ExternalOrderNumberPolicy } from "../../../lafoliecoffee/orders/domain/ports/external-order-number-policy.js";

/**
 * **La passation lit si la société qui commande donne une référence de
 * commande** (`reference-de-commande-du-client.md`, § 2). La commande
 * déclare le port, le compte client l'implémente sur son réglage ; la liaison
 * vit ici pour que ni l'un ni l'autre ne câble l'autre.
 *
 * `@Global` comme `PayerCommitmentRequirementsModule` : le consommateur est
 * `orders`, et le câblage ne vit dans aucun des deux modules.
 */
@Global()
@Module({
  providers: [{ provide: ExternalOrderNumberPolicy, useClass: PrismaExternalOrderNumberPolicy }],
  exports: [ExternalOrderNumberPolicy],
})
export class ExternalOrderNumberPolicyModule {}
