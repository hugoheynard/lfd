import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { LandedCostsReader, type LandedCostsView } from "../domain/ports/landed-costs.reader.js";

/** Adaptateur Prisma de la lecture des frais : les retirés n'en sortent pas. */
@Injectable()
export class PrismaLandedCostsReader extends LandedCostsReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async of(shipmentId: string): Promise<LandedCostsView | null> {
    const row = await this.prisma.folieShopShipment.findUnique({
      where: { id: shipmentId },
      select: {
        reference: true,
        landedCosts: {
          where: { withdrawnAt: null },
          orderBy: [{ addedAt: "asc" }, { id: "asc" }],
          select: {
            id: true,
            kind: true,
            amountCents: true,
            invoiceReference: true,
            allocation: true,
            addedAt: true,
            late: true,
          },
        },
      },
    });
    return row === null
      ? null
      : {
          shipmentId,
          reference: row.reference,
          costs: row.landedCosts,
          totalCents: row.landedCosts.reduce((sum, cost) => sum + cost.amountCents, 0),
        };
  }
}
