import type { Provider } from "@nestjs/common";

import { DeliveredSupplementDesking } from "./application/services/delivered-supplement-desking.js";
import { DeliveredSupplementJudge } from "./application/services/delivered-supplement-judge.js";
import { DeliveredSupplementWriting } from "./application/services/delivered-supplement-writing.js";
import { SupplementPricing } from "./application/services/supplement-pricing.js";
import { DeliveredSupplementDesk } from "./domain/ports/delivered-supplement.desk.js";
import { SupplementLinks } from "./domain/ports/supplement-links.js";
import { SupplementPricer } from "./domain/ports/supplement-pricer.js";
import { SupplementOriginReader } from "./domain/ports/supplement-origin.reader.js";
import { PrismaSupplementLinks } from "./infrastructure/prisma-supplement-links.js";
import { PrismaSupplementOriginReader } from "./infrastructure/prisma-supplement-origin.reader.js";

/**
 * Les providers du **complément constaté après coup** (lot P7,
 * `documentation/comptabilite/facturation/plan-pointage-avant-facture.md`,
 * § 35 révisé par le § 36) : le guichet publié à la validation à deux de la
 * comptabilité (`DeliveredSupplementDesk`, exporté), son juge, son chiffrage
 * au jour de la passation de l'origine, ses écritures, et les deux
 * adaptateurs des commandes. Ce que les bons de livraison répondent (le bon
 * de l'origine, son engagement, le bon né remis) vient de
 * `appBootstrap/delivery-note-planning.module.ts`. À part du module, qui
 * dépasse déjà la taille d'un fichier.
 */
export const DELIVERED_SUPPLEMENT_PROVIDERS: readonly Provider[] = [
  { provide: SupplementPricer, useClass: SupplementPricing },
  DeliveredSupplementJudge,
  DeliveredSupplementWriting,
  { provide: DeliveredSupplementDesk, useClass: DeliveredSupplementDesking },
  { provide: SupplementOriginReader, useClass: PrismaSupplementOriginReader },
  { provide: SupplementLinks, useClass: PrismaSupplementLinks },
];
