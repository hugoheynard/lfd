import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import { TableModel } from "../domain/entities/table-model.js";
import { TableModelRepository } from "../domain/ports/table-model.repository.js";
import { toTableModelSnapshot } from "./table-model.mapper.js";

/** `load` verrouille la ligne : deux gestes simultanés se suivent, et le second voit le premier. */
@Injectable()
export class PrismaTableModelRepository extends TableModelRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async load(id: string): Promise<TableModel | null> {
    await this.prisma
      .$queryRaw`SELECT "id" FROM "seating"."table_model" WHERE "id" = ${id} FOR UPDATE`;
    const row = await this.prisma.seatingTableModel.findUnique({ where: { id } });
    return row === null ? null : TableModel.rehydrate(toTableModelSnapshot(row));
  }

  async save(model: TableModel): Promise<void> {
    const { id, place, ...columns } = model.toPersistence();
    await this.prisma.seatingTableModel.upsert({
      where: { id },
      update: columns,
      create: { id, placeType: place.type, placeId: place.id, ...columns },
    });
  }
}
