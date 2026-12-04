import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../../platform/database/prisma.service.js";
import { V1ConversionStateReader } from "../domain/ports/v1-conversion-state.reader.js";
import type { V1ConversionRunSnapshot } from "../domain/v1-conversion-run.js";
import { RUN_ID, toRunSnapshot } from "./v1-conversion-run.mapper.js";

/** La ligne d'état, en lecture pour la page. */
@Injectable()
export class PrismaV1ConversionStateReader extends V1ConversionStateReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async read(): Promise<V1ConversionRunSnapshot> {
    return toRunSnapshot(
      await this.prisma.invoiceV1ConversionRun.findUnique({ where: { id: RUN_ID } }),
    );
  }
}
