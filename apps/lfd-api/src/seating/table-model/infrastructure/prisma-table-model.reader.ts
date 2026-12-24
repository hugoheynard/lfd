import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import type { SeatingRef } from "../../channels/subjects/index.js";
import type { TableModelSnapshot } from "../domain/entities/table-model.js";
import { TableModelReader } from "../domain/ports/table-model.reader.js";
import { toTableModelSnapshot } from "./table-model.mapper.js";

@Injectable()
export class PrismaTableModelReader extends TableModelReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async inPlace(place: SeatingRef): Promise<readonly TableModelSnapshot[]> {
    const rows = await this.prisma.seatingTableModel.findMany({
      where: { placeType: place.type, placeId: place.id },
      orderBy: [{ archivedAt: { sort: "desc", nulls: "first" } }, { name: "asc" }, { id: "asc" }],
    });
    return rows.map(toTableModelSnapshot);
  }
}
