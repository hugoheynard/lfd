import type { OrderClientele } from "@lfd/contracts";
import { Injectable } from "@nestjs/common";

import { CatalogViewers } from "../../catalog/application/catalog-viewers.service.js";
import { anonymousViewer, staffViewer } from "../../catalog/domain/catalog-viewer.js";
import { reachesAudience } from "../../catalog/domain/operation-access.js";
import { CatalogOperationsReader } from "../../catalog/domain/ports/catalog-operations.reader.js";
import {
  CatalogReader,
  type ResolvedCatalogItem,
} from "../../catalog/domain/ports/catalog.reader.js";
import { ReceivedOperationsReader } from "../../catalog/domain/ports/received-operations.reader.js";
import { shopSkuOf } from "../../catalog/domain/shop-sku.js";
import {
  OrderLineClassificationReader,
  type OrderLineClassification,
} from "../../orders/domain/ports/order-line-classification.reader.js";
import {
  GiftArticlesReader,
  GiftOperationsReader,
  type GiftArticle,
  type OperationSkus,
} from "../domain/ports/gift-articles.reader.js";

/**
 * Les articles des opérations, lus au catalogue : ce qu'on vend maintenant
 * (`CatalogOperationsReader`), et ce qu'une opération a porté, retirée comprise
 * (`ReceivedOperationsReader`).
 */
@Injectable()
export class CatalogBackedGiftOperationsReader extends GiftOperationsReader {
  constructor(
    private readonly selling: CatalogOperationsReader,
    private readonly received: ReceivedOperationsReader,
  ) {
    super();
  }

  async announcedTo(clientele: OrderClientele, at: Date): Promise<OperationSkus> {
    const operations = await this.selling.sellableSelections();
    return new Map(
      operations
        .filter(
          (operation) =>
            operation.announceFrom.getTime() <= at.getTime() &&
            reachesAudience(operation, clientele),
        )
        .map((operation) => [operation.key, shopSkusOf(operation.skus)]),
    );
  }

  async everIn(operationKey: string): Promise<readonly string[] | null> {
    const found = await this.find(operationKey);
    return found === undefined ? null : shopSkusOf(found.received.skus);
  }

  async runningIn(operationKey: string): Promise<readonly string[] | null> {
    const found = await this.find(operationKey);
    return found === undefined || found.withdrawnAt !== null
      ? null
      : shopSkusOf(found.received.skus);
  }

  private async find(operationKey: string) {
    const operations = await this.received.list();
    return operations.find(({ received }) => received.key === operationKey);
  }
}

/** L'article offert, et ce que le catalogue sert à chaque acheteur. */
@Injectable()
export class CatalogBackedGiftArticlesReader extends GiftArticlesReader {
  constructor(
    private readonly catalog: CatalogReader,
    private readonly viewers: CatalogViewers,
    private readonly classifications: OrderLineClassificationReader,
  ) {
    super();
  }

  /**
   * En lecteur d'équipe, sur la gamme pro puis sur la publique : un article
   * offert aux particuliers leur est masqué, et se lit donc chez les pros — ou
   * l'inverse. « Équipe seulement » se lit dans les deux.
   */
  async describe(skus: readonly string[]): Promise<ReadonlyMap<string, GiftArticle>> {
    const wanted = [...new Set(skus)];
    const found = new Map(await this.catalog.listByShopSkus(wanted, staffViewer("pro")));
    const missing = wanted.filter((sku) => !found.has(sku));
    for (const [sku, item] of await this.catalog.listByShopSkus(missing, staffViewer("public"))) {
      found.set(sku, item);
    }
    const known = await this.classifications.classify([...found.keys()]);
    return new Map([...found].map(([sku, item]) => [sku, articleOf(sku, item, known.get(sku))]));
  }

  async productsOf(skus: readonly string[]): Promise<ReadonlyMap<string, string>> {
    const known = await this.classifications.classify([...new Set(skus)]);
    return new Map([...known].map(([sku, { productId }]) => [sku, productId]));
  }

  async isSoldOnlineTo(sku: string, clientele: OrderClientele): Promise<boolean> {
    return (await this.catalog.listByShopSkus([sku], anonymousViewer(clientele))).has(sku);
  }

  async servedAmong(
    skus: readonly string[],
    companyId: string | null,
  ): Promise<ReadonlySet<string>> {
    const viewer = await this.viewers.forCompany(companyId);
    return new Set((await this.catalog.listByShopSkus(skus, viewer)).keys());
  }
}

function articleOf(
  sku: string,
  item: ResolvedCatalogItem,
  known: OrderLineClassification | undefined,
): GiftArticle {
  const image = item.thumbnail ?? item.image;
  return {
    sku,
    name: item.name,
    translations: item.translations.name,
    saleUnit: item.saleUnit,
    vatRate: item.vatRate,
    image: image === null ? null : { url: image.url, alt: image.alt, focal: image.focal },
    allergens: item.allergens,
    productId: known?.productId ?? null,
    categoryId: known?.categoryId ?? null,
    madeToOrder: known?.madeToOrder ?? null,
  };
}

/** Une opération porte des SKU de déclinaison, la commande des SKU de vente. */
function shopSkusOf(skus: readonly string[]): readonly string[] {
  return skus.map((sku) => shopSkuOf({ sku }));
}
