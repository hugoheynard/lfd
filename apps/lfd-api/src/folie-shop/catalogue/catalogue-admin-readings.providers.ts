import type { Provider } from "@nestjs/common";

import { ProductPriceHistoryReader } from "./product/domain/ports/product-price-history.reader.js";
import { GetGarmentVocabularyHandler } from "./product/garment/get-garment-vocabulary.js";
import { AdminGarmentVocabularyController } from "./product/http/admin-garment-vocabulary.controller.js";
import { PrismaProductPriceHistoryReader } from "./product/infrastructure/prisma-product-price-history.reader.js";
import { GetVocabulariesHandler } from "./vocabularies/application/get-vocabularies.js";
import { AdminVocabulariesController } from "./vocabularies/http/admin-vocabularies.controller.js";

/**
 * **Ce que les écrans d'administration lisent à l'ouverture**
 * (`plan-catalogue.md`, § 8.0) : les vocabulaires en une réponse, et
 * l'historique des prix d'un produit que sa fiche résume. À part du module,
 * qui resterait sinon au-delà de la taille d'un fichier.
 */
export const ADMIN_READING_CONTROLLERS = [
  AdminGarmentVocabularyController,
  AdminVocabulariesController,
] as const;

export const ADMIN_READING_PROVIDERS: readonly Provider[] = [
  GetGarmentVocabularyHandler,
  GetVocabulariesHandler,
  { provide: ProductPriceHistoryReader, useClass: PrismaProductPriceHistoryReader },
];
