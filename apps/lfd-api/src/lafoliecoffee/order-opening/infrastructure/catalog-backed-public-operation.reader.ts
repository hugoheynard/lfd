import { Injectable } from "@nestjs/common";

import type { Instant } from "../../../platform/context/request-context.js";
import { staffViewer } from "../../catalog/domain/catalog-viewer.js";
import { operationStateAt, reachesAudience } from "../../catalog/domain/operation-access.js";
import { CatalogOperationsReader } from "../../catalog/domain/ports/catalog-operations.reader.js";
import { CatalogReader } from "../../catalog/domain/ports/catalog.reader.js";
import { shopSkuOf } from "../../catalog/domain/shop-sku.js";
import {
  PublicOperationReader,
  type PublicOperation,
} from "../domain/ports/public-operation.reader.js";

/**
 * L'opération montrée seule aux particuliers, lue au catalogue par la règle même
 * de la vitrine (`operationStateAt`) : ce que la page ne montre plus, la
 * passation ne le vend plus.
 */
@Injectable()
export class CatalogBackedPublicOperationReader extends PublicOperationReader {
  constructor(
    private readonly operations: CatalogOperationsReader,
    private readonly catalog: CatalogReader,
  ) {
    super();
  }

  async shownAt(key: string, at: Instant): Promise<PublicOperation | null> {
    const operations = await this.operations.sellableSelections();
    const found = operations.find((operation) => operation.key === key);
    if (
      found === undefined ||
      !reachesAudience(found, "public") ||
      operationStateAt(found, at) === null
    ) {
      return null;
    }
    return { name: found.name.fr, skus: new Set(found.skus.map((sku) => shopSkuOf({ sku }))) };
  }

  /** En lecteur d'équipe : un article masqué aux particuliers garde son nom dans le refus. */
  async namesOf(skus: readonly string[]): Promise<ReadonlyMap<string, string>> {
    const items = await this.catalog.listByShopSkus(skus, staffViewer("public"));
    return new Map([...items].map(([sku, item]) => [sku, item.name]));
  }
}
