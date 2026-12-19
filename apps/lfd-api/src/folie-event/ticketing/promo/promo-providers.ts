import type { Provider, Type } from "@nestjs/common";

import { ApplyPromoCodeHandler } from "../selection/application/apply-promo-code.js";
import { ArchivePromoCodeHandler } from "./application/archive-promo-code.js";
import { DeclarePromoCodeHandler } from "./application/declare-promo-code.js";
import { ListPromoCodesHandler } from "./application/list-promo-codes.js";
import { RevisePromoCodeHandler } from "./application/revise-promo-code.js";
import { PromoCodeReader } from "./domain/ports/promo-code.reader.js";
import { PromoCodeRepository } from "./domain/ports/promo-code.repository.js";
import { AdminPromoCodesController } from "./http/admin-promo-codes.controller.js";
import {
  PrismaPromoCodeReader,
  PrismaPromoCodeRepository,
} from "./infrastructure/prisma-promo-codes.js";

/**
 * **Les codes promo** (`plan-e4.md`, § 5.6) : l'équipe les écrit, un acheteur
 * en pose un sur sa sélection. Rangé à part pour que le module de la
 * billetterie reste lisible.
 */
export const PROMO_CONTROLLERS: readonly Type[] = [AdminPromoCodesController];

export const PROMO_PROVIDERS: readonly Provider[] = [
  { provide: PromoCodeRepository, useClass: PrismaPromoCodeRepository },
  { provide: PromoCodeReader, useClass: PrismaPromoCodeReader },
  DeclarePromoCodeHandler,
  RevisePromoCodeHandler,
  ArchivePromoCodeHandler,
  ListPromoCodesHandler,
  ApplyPromoCodeHandler,
];
