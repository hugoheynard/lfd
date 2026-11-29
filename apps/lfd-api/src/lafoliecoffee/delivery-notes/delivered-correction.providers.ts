import type { Provider } from "@nestjs/common";

import { DeliveredCorrectionDesking } from "./application/services/delivered-correction-desking.js";
import { DeliveredCorrectionJudge } from "./application/services/delivered-correction-judge.js";
import { DeliveredCorrectionWriting } from "./application/services/delivered-correction-writing.js";
import { DepartureSources } from "./application/services/departure-sources.js";
import { DeliveredCorrectionDesk } from "./domain/ports/delivered-correction.desk.js";
import { DeliveredCorrectionRepository } from "./domain/ports/delivered-correction.repository.js";
import { DeliveredCorrectionsReader } from "./domain/ports/delivered-corrections.reader.js";
import { PrismaDeliveredCorrectionRepository } from "./infrastructure/prisma-delivered-correction.repository.js";

/**
 * **Le livré corrigé après la remise** (`plan-pointage-avant-facture.md`,
 * §§ 33 et 34) : l'entrée unique des écrivains du bon (`DepartureSources`), le
 * guichet que la validation à deux de la comptabilité injecte
 * (`DeliveredCorrectionDesk`, exporté), son juge, ses écritures, et le dépôt
 * de `delivery_note_correction` sous ses deux ports. À part du module, qui
 * dépasse déjà la taille d'un fichier.
 */
export const DELIVERED_CORRECTION_PROVIDERS: readonly Provider[] = [
  DepartureSources,
  DeliveredCorrectionJudge,
  DeliveredCorrectionWriting,
  { provide: DeliveredCorrectionDesk, useClass: DeliveredCorrectionDesking },
  PrismaDeliveredCorrectionRepository,
  { provide: DeliveredCorrectionRepository, useExisting: PrismaDeliveredCorrectionRepository },
  { provide: DeliveredCorrectionsReader, useExisting: PrismaDeliveredCorrectionRepository },
];
