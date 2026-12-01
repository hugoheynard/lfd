import type { Provider, Type } from "@nestjs/common";

import { SetExternalOrderNumberScopeHandler } from "./application/commands/set-external-order-number-scope.handler.js";
import { GetExternalOrderNumberScopeHandler } from "./application/queries/get-external-order-number-scope.handler.js";
import { ExternalOrderNumberScopeReader } from "./domain/ports/external-order-number-scope.reader.js";
import { ExternalOrderNumberScopeRepository } from "./domain/ports/external-order-number-scope.repository.js";
import { AdminCompanyExternalOrderNumberController } from "./http/admin-company-external-order-number.controller.js";
import { PrismaExternalOrderNumberScopeReader } from "./infrastructure/prisma-external-order-number-scope.reader.js";
import { PrismaExternalOrderNumberScopeRepository } from "./infrastructure/prisma-external-order-number-scope.repository.js";

/**
 * « Ce client donne une référence de commande » (plan
 * `plan-numero-de-commande-externe.md`, X1 et X2) : le geste et la lecture de
 * la carte de la fiche client. À part du module, qui dépasse déjà la taille
 * d'un fichier. La passation lit le réglage par `ExternalOrderNumberPolicy`,
 * relié dans `appBootstrap/external-order-number-policy.module.ts`.
 */
export const EXTERNAL_ORDER_NUMBER_PROVIDERS: readonly Provider[] = [
  SetExternalOrderNumberScopeHandler,
  GetExternalOrderNumberScopeHandler,
  {
    provide: ExternalOrderNumberScopeRepository,
    useClass: PrismaExternalOrderNumberScopeRepository,
  },
  { provide: ExternalOrderNumberScopeReader, useClass: PrismaExternalOrderNumberScopeReader },
];

export const EXTERNAL_ORDER_NUMBER_CONTROLLERS: readonly Type[] = [
  AdminCompanyExternalOrderNumberController,
];
