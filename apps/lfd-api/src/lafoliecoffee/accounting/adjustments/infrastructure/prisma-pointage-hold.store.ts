import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import {
  PointageHoldReader,
  type PointageHoldWrite,
  type PointageHoldWriter,
} from "../domain/ports/pointage-hold.store.js";
import type { PointageHold } from "../domain/services/pointage-hold.js";

/** La clé de l'unique ligne — tenue aussi par le CHECK `order_pointage_hold_single_row`. */
const HOLD_ID = "pointage";

/**
 * « Le pointage retient la facture », sur une ligne. Une classe pour les deux
 * ports, liés chacun par `useExisting` : c'est la même ligne.
 */
@Injectable()
export class PrismaPointageHoldStore extends PointageHoldReader implements PointageHoldWriter {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async read(): Promise<PointageHold | null> {
    const row = await this.prisma.orderPointageHold.findUnique({
      where: { id: HOLD_ID },
      select: { holds: true, enabledFrom: true },
    });
    return row;
  }

  async write(hold: PointageHoldWrite): Promise<void> {
    await this.prisma.orderPointageHold.upsert({
      where: { id: HOLD_ID },
      create: { id: HOLD_ID, ...hold },
      update: hold,
    });
  }
}
