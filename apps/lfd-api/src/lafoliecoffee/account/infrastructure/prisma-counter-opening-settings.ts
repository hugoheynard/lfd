import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import { CounterOpeningSettingsReader } from "../domain/ports/counter-opening-settings.reader.js";
import { CounterOpeningSettingsRepository } from "../domain/ports/counter-opening-settings.repository.js";
import {
  DEFAULT_COUNTER_OPENING_SETTINGS,
  type CounterOpeningSettings,
  type PosedCounterOpeningSettings,
} from "../domain/value-objects/counter-opening-settings.js";

/** La clé de l'unique ligne (CHECK `counter_opening_settings_single`). */
const SETTINGS_KEY = "counter";

/** Adaptateur Prisma de l'écriture : la ligne unique, créée au premier geste. */
@Injectable()
export class PrismaCounterOpeningSettingsRepository extends CounterOpeningSettingsRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async put(settings: PosedCounterOpeningSettings): Promise<void> {
    const row = {
      counterAccountsEnabled: settings.counterAccountsEnabled,
      prospectsEnabled: settings.prospectsEnabled,
      updatedAt: settings.updatedAt,
      updatedByStaffId: settings.updatedByStaffId,
    };
    await this.prisma.counterOpeningSettings.upsert({
      where: { key: SETTINGS_KEY },
      create: { key: SETTINGS_KEY, ...row },
      update: row,
    });
  }
}

/** Adaptateur Prisma de la lecture : ligne absente = les deux ouverts. */
@Injectable()
export class PrismaCounterOpeningSettingsReader extends CounterOpeningSettingsReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async current(): Promise<CounterOpeningSettings> {
    const row = await this.prisma.counterOpeningSettings.findUnique({
      where: { key: SETTINGS_KEY },
      select: {
        counterAccountsEnabled: true,
        prospectsEnabled: true,
        updatedAt: true,
        updatedByStaffId: true,
      },
    });
    return row ?? DEFAULT_COUNTER_OPENING_SETTINGS;
  }
}
