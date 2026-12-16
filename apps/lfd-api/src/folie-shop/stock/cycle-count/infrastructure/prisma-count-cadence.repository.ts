import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { CountCadence } from "../domain/entities/count-cadence.js";
import { CountCadenceRepository } from "../domain/ports/count-cadence.repository.js";

/** La seule ligne de la table (`stock_count_cadence_single`). */
const COMPANY = "company";

@Injectable()
export class PrismaCountCadenceRepository extends CountCadenceRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async load(): Promise<CountCadence> {
    const row = await this.prisma.folieShopStockCountCadence.findUnique({ where: { id: COMPANY } });
    return row === null ? CountCadence.standard() : CountCadence.rehydrate(row);
  }

  async save(cadence: CountCadence): Promise<void> {
    const { aMonths, bMonths, cMonths } = cadence.toPersistence();
    const months = { aMonths, bMonths, cMonths };
    await this.prisma.folieShopStockCountCadence.upsert({
      where: { id: COMPANY },
      create: { id: COMPANY, ...months },
      update: months,
    });
  }
}
