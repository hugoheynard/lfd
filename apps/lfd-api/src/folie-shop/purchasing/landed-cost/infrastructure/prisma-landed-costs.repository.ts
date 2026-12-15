import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { LandedCosts } from "../domain/entities/landed-costs.js";
import { reversalOf } from "./landed-cost.mapper.js";
import { LandedCostsRepository } from "../domain/ports/landed-costs.repository.js";

/**
 * Adaptateur Prisma des frais d'un conteneur. `load` verrouille le conteneur.
 * `save` ajoute les frais neufs et date les retraits et les contre-passations ; un montant écrit ne se
 * réécrit jamais, et la base le refuserait.
 */
@Injectable()
export class PrismaLandedCostsRepository extends LandedCostsRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async load(shipmentId: string): Promise<LandedCosts | null> {
    await this.prisma
      .$queryRaw`SELECT "id" FROM "folie_shop"."shipment" WHERE "id" = ${shipmentId} FOR UPDATE`;
    const row = await this.prisma.folieShopShipment.findUnique({
      where: { id: shipmentId },
      select: {
        reference: true,
        status: true,
        landedCosts: { orderBy: [{ addedAt: "asc" }, { id: "asc" }] },
      },
    });
    if (row === null) {
      return null;
    }
    return LandedCosts.rehydrate({
      shipmentId,
      shipmentReference: row.reference,
      shipmentStatus: row.status,
      costs: row.landedCosts.map(
        ({ shipmentId: _shipment, reversedAt, reversalReason, ...cost }) => ({
          ...cost,
          reversal: reversalOf({ reversedAt, reversalReason }),
        }),
      ),
    });
  }

  async save(costs: LandedCosts): Promise<void> {
    const { shipmentId, costs: all } = costs.toPersistence();
    await this.prisma.folieShopLandedCost.createMany({
      data: all.map(({ reversal: _reversal, ...cost }) => ({ ...cost, shipmentId })),
      skipDuplicates: true,
    });
    for (const { id, withdrawnAt, reversal } of all) {
      if (withdrawnAt !== null) {
        await this.prisma.folieShopLandedCost.updateMany({
          where: { id, withdrawnAt: null },
          data: { withdrawnAt },
        });
      }
      if (reversal !== null) {
        await this.prisma.folieShopLandedCost.updateMany({
          where: { id, reversedAt: null },
          data: { reversedAt: reversal.at, reversalReason: reversal.reason },
        });
      }
    }
  }
}
