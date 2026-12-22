import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import { DossierCopySettings } from "../domain/entities/dossier-copy-settings.js";
import { DossierCopySettingsReader } from "../domain/ports/dossier-copy-settings.reader.js";
import {
  DossierCopySettingsRepository,
  type DossierCopySettingsAuthor,
} from "../domain/ports/dossier-copy-settings.repository.js";

/** La clé de l'unique ligne. */
const KEY = "house";

const COPY_COLUMNS = {
  cover: true,
  recap: true,
  calendar: true,
  orders: true,
  deliveryNotes: true,
  resupplies: true,
  functionSheets: true,
  crates: true,
  pickupTable: true,
} as const;

/** Adaptateur Prisma de la lecture : la ligne relue repasse par l'agrégat. */
@Injectable()
export class PrismaDossierCopySettingsReader extends DossierCopySettingsReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async current(): Promise<DossierCopySettings | null> {
    const row = await this.prisma.productionDossierCopySettings.findUnique({
      where: { key: KEY },
      select: COPY_COLUMNS,
    });
    return row === null ? null : DossierCopySettings.of(row);
  }
}

/** Adaptateur Prisma de l'écriture : un `upsert` sur la clé naturelle. */
@Injectable()
export class PrismaDossierCopySettingsRepository extends DossierCopySettingsRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async save(
    settings: DossierCopySettings,
    at: Date,
    author: DossierCopySettingsAuthor,
  ): Promise<void> {
    const row = {
      ...settings.copies,
      updatedAt: at,
      updatedByStaffId: author.staffUserId,
      updatedByName: author.name,
    };
    await this.prisma.productionDossierCopySettings.upsert({
      where: { key: KEY },
      create: { key: KEY, ...row },
      update: row,
    });
  }
}
