import { Injectable } from "@nestjs/common";

import { isUniqueViolation } from "../../../platform/database/json-columns.js";
import { PrismaService } from "../../../platform/database/prisma.service.js";
import { SupplyOrderFile } from "../domain/entities/supply-order-file.js";
import { SupplyAlreadyOrderedError } from "../domain/errors/supply-order-errors.js";
import { SupplyOrderFileRepository } from "../domain/ports/supply-order-file.repository.js";

/** Adaptateur Prisma des liens. Rejoint l'unité de travail ambiante. */
@Injectable()
export class PrismaSupplyOrderFileRepository extends SupplyOrderFileRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async load(eventOrderId: string, supplierId: string): Promise<SupplyOrderFile> {
    const live = await this.prisma.eventSupplyOrder.findFirst({
      where: { eventOrderId, supplierId, releasedAt: null },
      select: { id: true, purchaseOrderId: true, orderId: true },
    });
    return SupplyOrderFile.rehydrate(eventOrderId, supplierId, live);
  }

  /**
   * Refermer d'abord : l'index partiel n'admet qu'un lien en vigueur. S'il refuse quand
   * même, un geste simultané est passé : la transaction est perdue, et avec elle le
   * numéro de l'autre commande, que rien ne peut plus lire.
   */
  async save(file: SupplyOrderFile): Promise<void> {
    if (file.released !== null) {
      const { link, gesture } = file.released;
      await this.prisma.eventSupplyOrder.update({
        where: { id: link.id },
        data: { releasedBy: gesture.by, releasedAt: gesture.at },
      });
    }
    if (file.attached === null) {
      return;
    }
    const { link, gesture } = file.attached;
    const { eventOrderId, supplierId } = file;
    try {
      await this.prisma.eventSupplyOrder.create({
        data: { ...link, eventOrderId, supplierId, placedBy: gesture.by, placedAt: gesture.at },
      });
    } catch (error: unknown) {
      throw isUniqueViolation(error) ? new SupplyAlreadyOrderedError(null) : error;
    }
  }
}
