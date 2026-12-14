import { Injectable } from "@nestjs/common";

import { CorruptedRecordError, isJsonRecord } from "../../../platform/database/json-columns.js";
import { PrismaService } from "../../../platform/database/prisma.service.js";
import { ProductionTrancheSettings } from "../domain/entities/production-tranche-settings.js";
import type { ProductionWave } from "../domain/entities/production-waves.js";
import { ProductionTrancheSettingsReader } from "../domain/ports/production-tranche-settings.reader.js";
import { PRODUCTION_TRANCHE_SETTINGS_KEY } from "./production-tranche-settings.key.js";

const WAVES_FIELD = "production_tranche_settings.waves";

/** Adaptateur Prisma de la lecture des tranches : la ligne relue repasse par l'agrégat. */
@Injectable()
export class PrismaProductionTrancheSettingsReader extends ProductionTrancheSettingsReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async current(): Promise<ProductionTrancheSettings | null> {
    const row = await this.prisma.productionTrancheSettings.findUnique({
      where: { key: PRODUCTION_TRANCHE_SETTINGS_KEY },
      select: { mode: true, fixedTranches: true, waves: true },
    });
    return row === null
      ? null
      : ProductionTrancheSettings.restore(row.mode, row.fixedTranches, wavesColumn(row.waves));
  }
}

/** `null` : aucune vague saisie (une ligne posée avant les vagues). La forme est vérifiée, pas castée. */
function wavesColumn(value: unknown): readonly ProductionWave[] {
  if (value === null) {
    return [];
  }
  if (!Array.isArray(value)) {
    throw new CorruptedRecordError(WAVES_FIELD);
  }
  return value.map((entry: unknown) => {
    if (
      !isJsonRecord(entry) ||
      typeof entry["label"] !== "string" ||
      typeof entry["startsAt"] !== "string"
    ) {
      throw new CorruptedRecordError(WAVES_FIELD);
    }
    return { label: entry["label"], startsAt: entry["startsAt"] };
  });
}
