import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../../platform/database/prisma.service.js";
import { ColourNameHolders } from "../domain/ports/colour-name-holders.js";
import type { ColourNameHolder } from "../domain/services/colour-name.js";

/** Qui porte une clé de nom : une couleur supprimée a une clé `NULL`, elle ne sort jamais d'ici. */
@Injectable()
export class PrismaColourNameHolders extends ColourNameHolders {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async holderOf(nameKey: string): Promise<ColourNameHolder | null> {
    const row = await this.prisma.folieShopColour.findUnique({
      where: { nameKey },
      select: { id: true, status: true },
    });
    if (row === null || row.status === "deleted") {
      return null;
    }
    return { id: row.id, status: row.status };
  }
}
