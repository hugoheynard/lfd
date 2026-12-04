import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../../platform/database/prisma.service.js";
import { V1ConversionRunRepository } from "../domain/ports/v1-conversion-run.repository.js";
import { V1ConversionRun } from "../domain/v1-conversion-run.js";
import { RUN_ID, runColumns, toRunSnapshot } from "./v1-conversion-run.mapper.js";

/**
 * Adaptateur Prisma de la ligne d'état unique : `upsert` sur `id = 'v1'`.
 * Sous l'unité de travail de la conversion, la relecture rejoint sa
 * transaction (`transactionalPrisma`).
 */
@Injectable()
export class PrismaV1ConversionRunRepository extends V1ConversionRunRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async load(): Promise<V1ConversionRun> {
    const row = await this.prisma.invoiceV1ConversionRun.findUnique({ where: { id: RUN_ID } });
    return V1ConversionRun.restore(toRunSnapshot(row));
  }

  async save(run: V1ConversionRun): Promise<void> {
    const columns = runColumns(run.snapshot());
    await this.prisma.invoiceV1ConversionRun.upsert({
      where: { id: RUN_ID },
      create: { id: RUN_ID, ...columns },
      update: columns,
    });
  }
}
