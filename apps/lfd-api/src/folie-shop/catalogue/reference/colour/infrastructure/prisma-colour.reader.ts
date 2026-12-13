import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../../platform/database/prisma.service.js";
import type { ListedReferenceStatus } from "../../../shared/domain/reference-status.js";
import { ColourReader, type ColourView } from "../domain/ports/colour.reader.js";
import { toView } from "./colour.mapper.js";

/** Adaptateur Prisma du port de lecture des couleurs ; le statut est dans le `where`. */
@Injectable()
export class PrismaColourReader extends ColourReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async list(status: ListedReferenceStatus): Promise<readonly ColourView[]> {
    const rows = await this.prisma.folieShopColour.findMany({
      where: { status },
      orderBy: { nameKey: "asc" },
    });
    return rows.map(toView);
  }

  async one(id: string): Promise<ColourView | null> {
    const row = await this.prisma.folieShopColour.findFirst({
      where: { id, status: { not: "deleted" } },
    });
    return row === null ? null : toView(row);
  }
}
