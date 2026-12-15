import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { PackingListLayouts } from "../domain/ports/packing-list-layouts.js";
import { PackingListLayout } from "../domain/value-objects/packing-list-layout.js";

/** Une ligne par fournisseur : le dernier choix confirmé. */
@Injectable()
export class PrismaPackingListLayouts extends PackingListLayouts {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async of(supplierId: string): Promise<PackingListLayout | null> {
    const row = await this.prisma.folieShopPackingListLayout.findUnique({ where: { supplierId } });
    return row === null
      ? null
      : PackingListLayout.of({
          carton: row.cartonColumn,
          pieces: row.piecesColumn,
          code: row.codeColumn,
          supplierReference: row.supplierReferenceColumn,
          size: row.sizeColumn,
          colour: row.colourColumn,
        });
  }

  async keep(supplierId: string, layout: PackingListLayout): Promise<void> {
    const { columns } = layout;
    const row = {
      cartonColumn: columns.carton,
      piecesColumn: columns.pieces,
      codeColumn: columns.code,
      supplierReferenceColumn: columns.supplierReference,
      sizeColumn: columns.size,
      colourColumn: columns.colour,
    };
    await this.prisma.folieShopPackingListLayout.upsert({
      where: { supplierId },
      create: { supplierId, ...row },
      update: row,
    });
  }
}
