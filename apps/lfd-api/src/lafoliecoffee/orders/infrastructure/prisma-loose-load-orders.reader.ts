import { Injectable } from "@nestjs/common";

import { LooseLoadOrdersReader } from "../../../delivery/channels/commerce/index.js";
import { PrismaService } from "../../../platform/database/prisma.service.js";

/**
 * **Les commandes qui partent en vrac**, relayées à la livraison — l'adaptateur
 * de `LooseLoadOrdersReader` : une commande sur stock (`supply = shelf`) n'a
 * jamais de bac. Une requête par identifiants ; aucun mur de société — la
 * livraison ne connaît la commande que par son identifiant opaque, comme
 * `PrismaDeliveryOrdersReader`.
 */
@Injectable()
export class PrismaLooseLoadOrdersReader extends LooseLoadOrdersReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async looseAmong(orderIds: readonly string[]): Promise<ReadonlySet<string>> {
    if (orderIds.length === 0) {
      return new Set();
    }
    const rows = await this.prisma.order.findMany({
      where: { id: { in: [...orderIds] }, supply: "shelf" },
      select: { id: true },
    });
    return new Set(rows.map((row) => row.id));
  }
}
