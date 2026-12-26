import type { SameDayPublicSelection } from "@lfd/backoffice-contracts";
import { Injectable } from "@nestjs/common";

import { staffViewer } from "../../catalog/domain/catalog-viewer.js";
import { reachesAudience } from "../../catalog/domain/operation-access.js";
import { CatalogReader } from "../../catalog/domain/ports/catalog.reader.js";
import { ReceivedOperationsReader } from "../../catalog/domain/ports/received-operations.reader.js";
import { UnknownSameDaySelectionError } from "../domain/order-cutoff-errors.js";

/**
 * **Ce qu'on AJOUTE à la sélection du jour même s'achète par un particulier.**
 * Une faute de frappe ou un article réservé aux pros fermerait aujourd'hui sans
 * le dire.
 *
 * Seulement les ajouts : un article retiré du catalogue depuis ne doit pas
 * empêcher de corriger le reste du réglage.
 */
@Injectable()
export class KnownSameDaySelection {
  constructor(
    private readonly operations: ReceivedOperationsReader,
    private readonly catalog: CatalogReader,
  ) {}

  /** @throws {UnknownSameDaySelectionError} un ajout que les particuliers n'achètent pas. */
  async ensureAdded(
    next: SameDayPublicSelection | null,
    current: SameDayPublicSelection | null,
  ): Promise<void> {
    const keys = added(next?.operationKeys, current?.operationKeys);
    const skus = added(next?.skus, current?.skus);
    const [unknownKeys, unknownSkus] = await Promise.all([
      this.unknownKeys(keys),
      this.unknownSkus(skus),
    ]);
    if (unknownKeys.length > 0 || unknownSkus.length > 0) {
      throw new UnknownSameDaySelectionError(unknownKeys, unknownSkus);
    }
  }

  private async unknownKeys(keys: readonly string[]): Promise<readonly string[]> {
    if (keys.length === 0) {
      return [];
    }
    const known = new Set(
      (await this.operations.list())
        .filter(
          ({ received, withdrawnAt }) =>
            withdrawnAt === null && reachesAudience(received, "public"),
        )
        .map(({ received }) => received.key),
    );
    return keys.filter((key) => !known.has(key));
  }

  private async unknownSkus(skus: readonly string[]): Promise<readonly string[]> {
    if (skus.length === 0) {
      return [];
    }
    const items = await this.catalog.listByShopSkus(skus, staffViewer("public"));
    return skus.filter((sku) => !items.has(sku));
  }
}

function added(
  next: readonly string[] | undefined,
  current: readonly string[] | undefined,
): readonly string[] {
  const before = new Set(current ?? []);
  return (next ?? []).filter((value) => !before.has(value));
}
