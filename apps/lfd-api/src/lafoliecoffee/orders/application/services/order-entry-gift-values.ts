import { ttcCentsFromHtMillicents } from "@lfd/money";
import { Injectable } from "@nestjs/common";

import { CatalogViewers } from "../../../catalog/application/catalog-viewers.service.js";
import { ProductCatalogReader } from "../../../catalog/domain/ports/product-catalog.reader.js";
import {
  GiftValuesReader,
  type GiftedBuyer,
} from "../../../order-gifts/domain/ports/gift-values.reader.js";
import type { OrderGiftValue } from "../../domain/value-objects/gift-line.js";

/**
 * **La valeur d'un cadeau** (`documentation/promotions/plan-une-seule-bouteille.md`,
 * U2) : le prix d'entrée que `OrderLinePricing` donne à la ligne de cet acheteur, lu au
 * même catalogue, avant le moindre étage. Une quantité n'y change rien : le palier est
 * un étage.
 *
 * Le lecteur est celui du rayon, pas celui de la caisse : un article réservé à un autre
 * compte, hors carte, masqué ou « Équipe seulement » y est absent, au lieu d'être refusé.
 */
@Injectable()
export class OrderEntryGiftValues extends GiftValuesReader {
  constructor(
    private readonly catalog: ProductCatalogReader,
    private readonly viewers: CatalogViewers,
  ) {
    super();
  }

  async valueOf(sku: string, buyer: GiftedBuyer): Promise<OrderGiftValue | null> {
    const viewer = await this.viewers.forCompany(buyer.companyId);
    const item = (await this.catalog.resolveMany([sku], viewer)).get(sku);
    if (item === undefined || item.unitPriceMillicents <= 0) {
      return null;
    }
    // L'étiquette du particulier, par la fonction qui scelle celle de ses lignes.
    const ttcCents =
      buyer.clientele === "public"
        ? ttcCentsFromHtMillicents(item.unitPriceMillicents, item.vatRate)
        : 0;
    return { millicents: item.unitPriceMillicents, ttcCents: ttcCents > 0 ? ttcCents : null };
  }
}
