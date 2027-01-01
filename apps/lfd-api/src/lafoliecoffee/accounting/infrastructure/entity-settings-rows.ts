import type { IssuerSettings } from "../../../invoicing/channels/readings/issuer-settings.js";
import { readPace } from "../../../platform/database/read-pace.js";
import type { PrismaService } from "../../../platform/database/prisma.service.js";
import type { EntityCollectionSettings } from "../domain/entities/entity-collection-settings.js";
import {
  issuerSettingsOfRecord,
  type InvoiceIssuerSettings,
} from "../../../invoicing/channels/issuer/index.js";
import {
  EntityCollectionSettingsMissingError,
  InvoiceIssuerMissingError,
} from "../domain/errors/entity-settings-errors.js";
import { BANK_LIMITS_SELECT, toCollectionSettings } from "./entity-settings.mapper.js";

/** La facturation et les réglages du prélèvement d'une entité, rebâtis. */
export interface EntitySettings {
  readonly issuer: InvoiceIssuerSettings;
  readonly collection: EntityCollectionSettings;
}

/**
 * Les deux agrégats de l'application pour un lot d'entités, en quatre requêtes
 * quel que soit le nombre d'entités — les lecteurs qui composent la fiche ou
 * l'instantané du créancier les lisent ici, dans l'unité de travail de
 * l'appelant. Les réglages de l'émetteur sont lus au canal de la facture
 * (`IssuerSettings`) ; ceux du prélèvement, dans les tables de l'application.
 *
 * Une ligne absente lève une erreur **nommée** au moment où l'entité est
 * demandée : jamais un 404 générique, jamais une valeur inventée.
 */
export async function loadEntitySettings(
  prisma: PrismaService,
  issuerSettings: IssuerSettings,
  legalEntityIds: readonly string[],
): Promise<(legalEntityId: string) => EntitySettings> {
  const ids = [...legalEntityIds];
  const start = readPace();
  const [issuers, collections, limits] = await Promise.all([
    start(() => issuerSettings.of(ids)),
    start(() =>
      prisma.entityCollectionSettings.findMany({ where: { legalEntityId: { in: ids } } }),
    ),
    start(() =>
      prisma.legalEntityBankLimits.findMany({
        where: { legalEntityId: { in: ids } },
        select: { legalEntityId: true, ...BANK_LIMITS_SELECT },
      }),
    ),
  ]);
  const issuerOf = new Map(issuers.map((row) => [row.legalEntityId, row]));
  const collectionOf = new Map(collections.map((row) => [row.legalEntityId, row]));
  return (legalEntityId) => {
    const issuer = issuerOf.get(legalEntityId);
    if (issuer === undefined) {
      throw new InvoiceIssuerMissingError(legalEntityId);
    }
    const collection = collectionOf.get(legalEntityId);
    if (collection === undefined) {
      throw new EntityCollectionSettingsMissingError(legalEntityId);
    }
    return {
      issuer: issuerSettingsOfRecord(issuer),
      collection: toCollectionSettings(
        collection,
        limits.filter((row) => row.legalEntityId === legalEntityId),
      ),
    };
  };
}
