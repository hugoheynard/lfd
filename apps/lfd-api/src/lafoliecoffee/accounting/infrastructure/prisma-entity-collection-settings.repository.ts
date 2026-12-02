import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import type { EntityCollectionSettings } from "../domain/entities/entity-collection-settings.js";
import { LegalEntityChangedConcurrentlyError } from "../domain/errors/creditor-account-review-errors.js";
import { EntityCollectionSettingsRepository } from "../domain/ports/entity-collection-settings.repository.js";
import {
  BANK_LIMITS_SELECT,
  collectionSettingsColumns,
  toCollectionSettings,
} from "./entity-settings.mapper.js";

/**
 * Adaptateur Prisma des réglages du prélèvement d'une entité.
 *
 * Même verrou optimiste que l'entité, sur SA ligne. Les plafonds de la banque
 * s'écrivent après, une ligne par schéma connu de l'agrégat — vides compris :
 * effacer un plafond est une écriture, pas une suppression. Le tout dans la
 * transaction de l'appelant (même client Prisma, CLS).
 */
@Injectable()
export class PrismaEntityCollectionSettingsRepository extends EntityCollectionSettingsRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async load(legalEntityId: string): Promise<EntityCollectionSettings | null> {
    const row = await this.prisma.entityCollectionSettings.findUnique({
      where: { legalEntityId },
    });
    if (row === null) {
      return null;
    }
    const limits = await this.prisma.legalEntityBankLimits.findMany({
      where: { legalEntityId },
      select: BANK_LIMITS_SELECT,
    });
    return toCollectionSettings(row, limits);
  }

  /** @throws {LegalEntityChangedConcurrentlyError} la ligne a changé depuis la lecture. */
  async save(settings: EntityCollectionSettings): Promise<void> {
    const snapshot = settings.toPersistence();
    const columns = collectionSettingsColumns(snapshot);
    const next = snapshot.version + 1;
    const updated = await this.prisma.entityCollectionSettings.updateMany({
      where: { legalEntityId: snapshot.legalEntityId, version: snapshot.version },
      data: { ...columns, version: next },
    });
    if (updated.count === 0) {
      await this.createOrRefuse(snapshot.legalEntityId, columns, next);
    }
    settings.persistedAsNextVersion();
    await this.saveBankLimits(settings);
  }

  private async createOrRefuse(
    legalEntityId: string,
    columns: ReturnType<typeof collectionSettingsColumns>,
    version: number,
  ): Promise<void> {
    const existing = await this.prisma.entityCollectionSettings.findUnique({
      where: { legalEntityId },
      select: { legalEntityId: true },
    });
    if (existing !== null) {
      throw new LegalEntityChangedConcurrentlyError(legalEntityId);
    }
    await this.prisma.entityCollectionSettings.create({
      data: { legalEntityId, ...columns, version },
    });
  }

  private async saveBankLimits(settings: EntityCollectionSettings): Promise<void> {
    const legalEntityId = settings.legalEntityId;
    for (const { scheme, ...limits } of settings.bankLimitsToPersistence()) {
      await this.prisma.legalEntityBankLimits.upsert({
        where: { legalEntityId_scheme: { legalEntityId, scheme } },
        create: { legalEntityId, scheme, ...limits },
        update: limits,
      });
    }
  }
}
