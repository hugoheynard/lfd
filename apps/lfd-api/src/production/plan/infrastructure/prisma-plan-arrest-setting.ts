import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import { PlanArrestSetting } from "../domain/entities/plan-arrest-setting.js";
import { PlanArrestSettingReader } from "../domain/ports/plan-arrest-setting.reader.js";
import {
  type PlanArrestSettingAuthor,
  PlanArrestSettingRepository,
} from "../domain/ports/plan-arrest-setting.repository.js";

/** La clé de l'unique ligne. */
const KEY = "house";

/** Adaptateur Prisma de la lecture : la ligne relue repasse par l'agrégat. */
@Injectable()
export class PrismaPlanArrestSettingReader extends PlanArrestSettingReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async current(): Promise<PlanArrestSetting | null> {
    const row = await this.prisma.productionPlanArrestSetting.findUnique({
      where: { key: KEY },
      select: { mode: true, fallbackDaysBefore: true, fallbackTime: true, updatedAt: true },
    });
    return row === null ? null : PlanArrestSetting.restore(row, row.updatedAt);
  }
}

/** Adaptateur Prisma de l'écriture : un `upsert` sur la clé naturelle. */
@Injectable()
export class PrismaPlanArrestSettingRepository extends PlanArrestSettingRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async save(setting: PlanArrestSetting, at: Date, author: PlanArrestSettingAuthor): Promise<void> {
    const row = {
      ...setting.toPersistence(),
      updatedAt: at,
      updatedByStaffId: author.staffUserId,
      updatedByName: author.name,
    };
    await this.prisma.productionPlanArrestSetting.upsert({
      where: { key: KEY },
      create: { key: KEY, ...row },
      update: row,
    });
  }
}
