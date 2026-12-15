import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import type { SupplierReturnSnapshot } from "../domain/entities/supplier-return-state.js";
import { SupplierReturnValueReader } from "../domain/ports/supplier-return-value.reader.js";
import { RETURN_PARTS, toSnapshot } from "./supplier-return.mapper.js";

@Injectable()
export class PrismaSupplierReturnValueReader extends SupplierReturnValueReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async one(id: string): Promise<SupplierReturnSnapshot | null> {
    const row = await this.prisma.folieShopSupplierReturn.findUnique({
      where: { id },
      include: RETURN_PARTS,
    });
    return row === null ? null : toSnapshot(row);
  }
}
