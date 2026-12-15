import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import type { IncomingStock } from "../../channels/incoming-stock.reader.js";
import { TransfersInTransit } from "../domain/ports/transfers-in-transit.js";

/** Une requête : les lignes des transferts expédiés. La base tient qu'ils ont tous leur jour prévu. */
@Injectable()
export class PrismaTransfersInTransit extends TransfersInTransit {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async carrying(skus: readonly string[]): Promise<readonly IncomingStock[]> {
    const rows = await this.prisma.folieShopStockTransferLine.findMany({
      where: {
        itemRef: { in: [...skus] },
        transfer: { status: "shipped", expectedArrivalOn: { not: null } },
      },
      include: {
        transfer: {
          select: { id: true, reference: true, destinationId: true, expectedArrivalOn: true },
        },
      },
    });
    return rows.flatMap(({ itemRef, quantity, transfer }) =>
      transfer.expectedArrivalOn === null
        ? []
        : [
            {
              sku: itemRef,
              locationId: transfer.destinationId,
              pieces: quantity,
              expectedOn: transfer.expectedArrivalOn.toISOString().slice(0, 10),
              source: { kind: "transfer", id: transfer.id, reference: transfer.reference },
            } as const,
          ],
    );
  }
}
