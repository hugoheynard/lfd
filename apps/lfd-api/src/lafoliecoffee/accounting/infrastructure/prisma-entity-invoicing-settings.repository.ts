import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import { EntityInvoicingSettings } from "../domain/entities/entity-invoicing-settings.js";
import { AutoInvoicingChangedConcurrentlyError } from "../domain/errors/entity-invoicing-settings-errors.js";
import { EntityInvoicingSettingsRepository } from "../domain/ports/entity-invoicing-settings.repository.js";

/** La ligne telle que l'adaptateur la lit. */
interface EntityInvoicingSettingsRow {
  readonly legalEntityId: string;
  readonly autoInvoicingSince: Date | null;
  readonly version: number;
}

/** Ligne → agrégat. */
function toDomain(row: EntityInvoicingSettingsRow): EntityInvoicingSettings {
  return EntityInvoicingSettings.reconstitute(row);
}

/** Agrégat → colonnes écrites (hors clé et version). */
function toColumns(settings: EntityInvoicingSettings): { autoInvoicingSince: Date | null } {
  return { autoInvoicingSince: settings.toPersistence().autoInvoicingSince };
}

/**
 * Adaptateur Prisma des réglages de la facturation d'une entité.
 *
 * Une entité sans ligne se lit éteinte. La première bascule CRÉE la ligne
 * (`ON CONFLICT DO NOTHING`) : deux « Activer » simultanés sur une entité
 * sans ligne lisent tous deux l'état absent, et le second ne crée rien — il
 * est refusé plutôt que d'écraser. Ensuite, l'écriture est conditionnée sur la
 * `version` lue. Dans la transaction de l'appelant (même client Prisma, CLS).
 */
@Injectable()
export class PrismaEntityInvoicingSettingsRepository extends EntityInvoicingSettingsRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async load(legalEntityId: string): Promise<EntityInvoicingSettings> {
    const row = await this.prisma.entityInvoicingSettings.findUnique({
      where: { legalEntityId },
      select: { legalEntityId: true, autoInvoicingSince: true, version: true },
    });
    return row === null ? EntityInvoicingSettings.absent(legalEntityId) : toDomain(row);
  }

  /** @throws {AutoInvoicingChangedConcurrentlyError} la ligne a changé (ou est née) depuis la lecture. */
  async save(settings: EntityInvoicingSettings): Promise<void> {
    const { legalEntityId, version, stored } = settings.toPersistence();
    const next = version + 1;
    const written = stored
      ? await this.prisma.entityInvoicingSettings.updateMany({
          where: { legalEntityId, version },
          data: { ...toColumns(settings), version: next },
        })
      : await this.prisma.entityInvoicingSettings.createMany({
          data: [{ legalEntityId, ...toColumns(settings), version: next }],
          skipDuplicates: true,
        });
    if (written.count === 0) {
      throw new AutoInvoicingChangedConcurrentlyError(legalEntityId);
    }
    settings.persistedAsNextVersion();
  }
}
