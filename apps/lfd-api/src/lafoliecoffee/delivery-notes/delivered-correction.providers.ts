import type { Provider } from "@nestjs/common";

import { DeliveredCorrectionDesking } from "./application/services/delivered-correction-desking.js";
import { DeliveredCorrectionJudge } from "./application/services/delivered-correction-judge.js";
import { DeliveredCorrectionWriting } from "./application/services/delivered-correction-writing.js";
import { DepartureSources } from "./application/services/departure-sources.js";
import { DeliveredReviewDesking } from "./application/services/delivered-review-desking.js";
import { DeliveredReviewJudge } from "./application/services/delivered-review-judge.js";
import { DeliveredReviewGestureSupplement } from "./application/services/delivered-review-gesture-supplement.js";
import { OriginalPriceLock } from "./application/services/original-price-lock.js";
import { SubstitutionDesking } from "./application/services/substitution-desking.js";
import { SubstitutionJudge } from "./application/services/substitution-judge.js";
import { DeliveredCorrectionDesk } from "./domain/ports/delivered-correction.desk.js";
import { DeliveredReviewDesk } from "./domain/ports/delivered-review.desk.js";
import { DeliveredCorrectionRepository } from "./domain/ports/delivered-correction.repository.js";
import { DeliveredCorrectionsReader } from "./domain/ports/delivered-corrections.reader.js";
import { OrderCorrectionsReader } from "./domain/ports/order-corrections.reader.js";
import { SubstitutionDesk } from "./domain/ports/substitution.desk.js";
import { PrismaDeliveredCorrectionRepository } from "./infrastructure/prisma-delivered-correction.repository.js";
import { PrismaOrderCorrectionsReader } from "./infrastructure/prisma-order-corrections.reader.js";

/**
 * **Le livré corrigé après la remise** (`le-pointage-et-les-rattrapages.md`) : l'entrée unique des écrivains du bon (`DepartureSources`), le
 * guichet que la validation à deux de la comptabilité injecte
 * (`DeliveredCorrectionDesk`, exporté), son juge, ses écritures, et le dépôt
 * de `delivery_note_correction` sous ses deux ports. À part du module, qui
 * dépasse déjà la taille d'un fichier.
 *
 * Le remplacement d'un article (§ 35, partie 7) y vit aussi : son guichet
 * (`SubstitutionDesk`, exporté) compose la correction et le complément que
 * les commandes publient (`DeliveredSupplementPlacing`), dans une seule unité.
 */
export const DELIVERED_CORRECTION_PROVIDERS: readonly Provider[] = [
  DepartureSources,
  DeliveredCorrectionJudge,
  DeliveredCorrectionWriting,
  { provide: DeliveredCorrectionDesk, useClass: DeliveredCorrectionDesking },
  SubstitutionJudge,
  { provide: SubstitutionDesk, useClass: SubstitutionDesking },
  // « Revoir le bon remis » : son guichet compose les deux précédents, et le
  // verrou du prix d'origine tient pour tous ceux qui changent la base du bon.
  OriginalPriceLock,
  DeliveredReviewJudge,
  DeliveredReviewGestureSupplement,
  { provide: DeliveredReviewDesk, useClass: DeliveredReviewDesking },
  PrismaDeliveredCorrectionRepository,
  { provide: DeliveredCorrectionRepository, useExisting: PrismaDeliveredCorrectionRepository },
  { provide: DeliveredCorrectionsReader, useExisting: PrismaDeliveredCorrectionRepository },
  // Les corrections d'une commande, que le bon rectifié et la fiche commande lisent.
  { provide: OrderCorrectionsReader, useClass: PrismaOrderCorrectionsReader },
];
