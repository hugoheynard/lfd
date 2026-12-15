import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { IdGenerator } from "../../../../platform/id/id-generator.js";
import type { PackingList } from "../domain/entities/packing-list.js";
import { PackingListRepository } from "../domain/ports/packing-list.repository.js";

/**
 * Adaptateur Prisma d'une liste confirmée : l'ancienne se date, la nouvelle
 * s'écrit avec ses cartons. Une seule liste en vigueur par fournisseur et par
 * conteneur, tenue aussi par `packing_list_current`.
 */
@Injectable()
export class PrismaPackingListRepository extends PackingListRepository {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ids: IdGenerator,
  ) {
    super();
  }

  async replaceWith(list: PackingList): Promise<void> {
    const { cartons, ...columns } = list.toPersistence();
    await this.prisma.folieShopPackingList.updateMany({
      where: { shipmentId: columns.shipmentId, supplierId: columns.supplierId, replacedAt: null },
      data: { replacedAt: columns.importedAt },
    });
    await this.prisma.folieShopPackingList.create({ data: columns });
    const rows = cartons.map((carton, index) => ({
      id: this.ids.next(),
      position: index + 1,
      ...carton,
    }));
    await this.prisma.folieShopPackingCarton.createMany({
      data: rows.map(({ id, position, number }) => ({
        id,
        packingListId: columns.id,
        position,
        number,
      })),
    });
    await this.prisma.folieShopPackingCartonLine.createMany({
      data: rows.flatMap(({ id, contents }) =>
        contents.map((content) => ({ cartonId: id, ...content })),
      ),
    });
  }
}
