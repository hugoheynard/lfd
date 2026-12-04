import type { PrismaService } from "../../../platform/database/prisma.service.js";
import type { EntityCollectionSettings } from "../domain/entities/entity-collection-settings.js";
import type { InvoiceIssuerSettings } from "../domain/entities/invoice-issuer-settings.js";
import {
  EntityCollectionSettingsMissingError,
  InvoiceIssuerMissingError,
} from "../domain/errors/entity-settings-errors.js";
import {
  BANK_LIMITS_SELECT,
  toCollectionSettings,
  toInvoiceIssuerSettings,
} from "./entity-settings.mapper.js";

/** La facturation et les réglages du prélèvement d'une entité, rebâtis. */
export interface EntitySettings {
  readonly issuer: InvoiceIssuerSettings;
  readonly collection: EntityCollectionSettings;
}

/**
 * Les deux agrégats de l'application pour un lot d'entités, en quatre requêtes
 * quel que soit le nombre d'entités — les lecteurs qui composent la fiche ou
 * l'instantané du créancier les lisent ici, dans l'unité de travail de
 * l'appelant.
 *
 * Une ligne absente lève une erreur **nommée** au moment où l'entité est
 * demandée : jamais un 404 générique, jamais une valeur inventée.
 */
export async function loadEntitySettings(
  prisma: PrismaService,
  legalEntityIds: readonly string[],
): Promise<(legalEntityId: string) => EntitySettings> {
  const ids = [...legalEntityIds];
  // L'une après l'autre : dans une transaction, elles partagent une connexion.
  const issuers = await prisma.invoiceIssuer.findMany({ where: { legalEntityId: { in: ids } } });
  const collections = await prisma.entityCollectionSettings.findMany({
    where: { legalEntityId: { in: ids } },
  });
  const limits = await prisma.legalEntityBankLimits.findMany({
    where: { legalEntityId: { in: ids } },
    select: { legalEntityId: true, ...BANK_LIMITS_SELECT },
  });
  const issued = await prisma.invoice.findMany({
    where: { legalEntityId: { in: ids } },
    distinct: ["legalEntityId"],
    select: { legalEntityId: true },
  });
  const issuedBy = new Set(issued.map((row) => row.legalEntityId));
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
      issuer: toInvoiceIssuerSettings(issuer, issuedBy.has(legalEntityId)),
      collection: toCollectionSettings(
        collection,
        limits.filter((row) => row.legalEntityId === legalEntityId),
      ),
    };
  };
}
