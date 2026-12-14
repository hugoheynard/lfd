import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import {
  AdjustmentFourEyesReader,
  type AdjustmentFourEyesWrite,
  type AdjustmentFourEyesWriter,
} from "../domain/ports/adjustment-four-eyes.store.js";
import type { AdjustmentFourEyes } from "../domain/services/review-safeguards.js";

/** La clé de l'unique ligne — tenue aussi par le CHECK `adjustment_four_eyes_single_row`. */
const FOUR_EYES_ID = "four_eyes";

/**
 * « Validation à quatre yeux », sur une ligne. Une classe pour les deux
 * ports, liés chacun par `useExisting` : c'est la même ligne.
 */
@Injectable()
export class PrismaAdjustmentFourEyesStore
  extends AdjustmentFourEyesReader
  implements AdjustmentFourEyesWriter
{
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async read(): Promise<AdjustmentFourEyes | null> {
    return this.prisma.adjustmentFourEyes.findUnique({
      where: { id: FOUR_EYES_ID },
      select: { enabled: true },
    });
  }

  async write(setting: AdjustmentFourEyesWrite): Promise<void> {
    await this.prisma.adjustmentFourEyes.upsert({
      where: { id: FOUR_EYES_ID },
      create: { id: FOUR_EYES_ID, ...setting },
      update: setting,
    });
  }
}
