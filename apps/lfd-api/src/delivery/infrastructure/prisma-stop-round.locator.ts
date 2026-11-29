import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../platform/database/prisma.service.js";
import { StopRoundLocator } from "../domain/ports/stop-round.locator.js";

/**
 * La tournée d'un arrêt, lue sur `delivery_round_stop` — une table de la
 * livraison. Sans verrou : l'appelant verrouille ensuite la tournée, puis
 * relit l'arrêt dans l'agrégat. Un déplacement entre les deux n'arrive pas
 * sur une tournée partie (I6), et l'agrégat refuse un arrêt qui n'est plus le
 * sien.
 */
@Injectable()
export class PrismaStopRoundLocator extends StopRoundLocator {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async roundOf(stopId: string): Promise<string | null> {
    const row = await this.prisma.deliveryRoundStop.findFirst({
      where: { id: stopId, removedAt: null },
      select: { roundId: true },
    });
    return row?.roundId ?? null;
  }
}
