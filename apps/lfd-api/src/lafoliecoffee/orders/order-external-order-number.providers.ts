import type { Provider, Type } from "@nestjs/common";

import { CorrectExternalOrderNumberHandler } from "./application/commands/correct-external-order-number.handler.js";
import { GetExternalOrderNumberAcceptanceHandler } from "./application/queries/get-external-order-number-acceptance.handler.js";
import { ExternalOrderNumberWallReader } from "./domain/ports/external-order-number-wall.reader.js";
import { OrderExternalOrderNumberRepository } from "./domain/ports/order-external-order-number.repository.js";
import { AdminOrderExternalOrderNumberController } from "./http/admin-order-external-order-number.controller.js";
import { MyExternalOrderNumberController } from "./http/my-external-order-number.controller.js";
import { MyOrderExternalOrderNumberController } from "./http/my-order-external-order-number.controller.js";
import { PrismaExternalOrderNumberWallReader } from "./infrastructure/prisma-external-order-number-wall.reader.js";
import { PrismaOrderExternalOrderNumberRepository } from "./infrastructure/prisma-order-external-order-number.repository.js";

/**
 * La référence de commande du client, corrigée (plan
 * `plan-numero-de-commande-externe.md`, X5 et Q3) : par l'équipe et par le
 * client ; et le champ de la boutique, qui lit le réglage de la passation.
 * À part du module, qui dépasse déjà la taille d'un fichier.
 * `ExternalOrderNumberPolicy` vient de `ExternalOrderNumberPolicyModule` ;
 * `AccountOrderEngagementReader` et `QuotedOrdersReader` sont reliés comme
 * pour l'engagement budgétaire.
 */
export const ORDER_EXTERNAL_ORDER_NUMBER_PROVIDERS: readonly Provider[] = [
  CorrectExternalOrderNumberHandler,
  GetExternalOrderNumberAcceptanceHandler,
  {
    provide: OrderExternalOrderNumberRepository,
    useClass: PrismaOrderExternalOrderNumberRepository,
  },
  { provide: ExternalOrderNumberWallReader, useClass: PrismaExternalOrderNumberWallReader },
];

export const ORDER_EXTERNAL_ORDER_NUMBER_CONTROLLERS: readonly Type[] = [
  AdminOrderExternalOrderNumberController,
  MyOrderExternalOrderNumberController,
  MyExternalOrderNumberController,
];
