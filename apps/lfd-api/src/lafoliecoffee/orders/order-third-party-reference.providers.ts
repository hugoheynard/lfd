import type { Provider } from "@nestjs/common";

import { RecordThirdPartyReferenceHandler } from "./application/commands/record-third-party-reference.handler.js";
import { OrderThirdPartyReferenceRepository } from "./domain/ports/order-third-party-reference.repository.js";
import { PrismaOrderThirdPartyReferenceRepository } from "./infrastructure/prisma-order-third-party-reference.repository.js";

/**
 * Les providers de la **référence d'application tierce** notée après la
 * passation (`commande-particulier-reglee-en-boutique.md`, § 8.2). À part du module,
 * qui dépasse déjà la taille d'un fichier. La route vit dans
 * `AdminCounterThirdPartyReferenceController`.
 */
export const ORDER_THIRD_PARTY_REFERENCE_PROVIDERS: readonly Provider[] = [
  RecordThirdPartyReferenceHandler,
  {
    provide: OrderThirdPartyReferenceRepository,
    useClass: PrismaOrderThirdPartyReferenceRepository,
  },
];
