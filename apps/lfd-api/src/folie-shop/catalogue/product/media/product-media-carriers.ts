import { Injectable } from "@nestjs/common";

import {
  MediaCarriers,
  type Carrier,
  type ImageReplacement,
} from "../../../../media/channels/carriers/media-carriers.js";
import type { WriteTicket } from "../../../../platform/journal/scoped-journal.js";
import { ProductImageHolders } from "../domain/ports/product-image-holders.js";
import { ProductRepository } from "../domain/ports/product.repository.js";

/**
 * **Ce que la Folie Shop répond à la médiathèque** (`media/channels/carriers/`) :
 * quels produits affichent une image, et le remplacement d'une image dans
 * leurs galeries (`le-catalogue.md`, § 5.8). La racine de composition
 * l'ajoute aux porteurs que la médiathèque interroge ensemble
 * (`appBootstrap/wiring/media/media-carriers.module.ts`) : sans lui, la médiathèque
 * supprimerait une image qu'un produit affiche.
 *
 * Un produit archivé porte encore ses images (il se restaure avec elles), et
 * la galerie d'une couleur retirée de l'axe aussi : tous deux comptent. Un
 * produit supprimé ne compte plus.
 */
@Injectable()
export class ProductMediaCarriers extends MediaCarriers {
  constructor(
    private readonly holders: ProductImageHolders,
    private readonly products: ProductRepository,
  ) {
    super();
  }

  usesOf(urls: readonly string[]): Promise<ReadonlyMap<string, number>> {
    return this.holders.usesOf(urls);
  }

  async carriersOf(url: string): Promise<readonly Carrier[]> {
    const holders = await this.holders.holdersOf(url);
    return holders.map(({ productId, label }) => ({
      kind: "folie_shop_product",
      id: productId,
      label,
    }));
  }

  /**
   * Chaque produit qui montre `from` est chargé, repointé par l'agrégat (qui
   * ne garde `to` qu'une fois par galerie) puis enregistré, dans la
   * transaction de la médiathèque.
   *
   * Le laissez-passer n'est pas lu : il prouve que la médiathèque a tracé le
   * remplacement (`media_asset.replaced`) dans la même transaction. Le produit
   * n'écrit pas de fait de plus — ce n'est pas un geste sur sa fiche.
   */
  async repoint({ from, to }: ImageReplacement, ticket: WriteTicket): Promise<number> {
    void ticket;
    const holders = await this.holders.holdersOf(from);
    let changed = 0;
    for (const { productId } of holders) {
      const product = await this.products.load(productId);
      if (product !== null && product.presentation.repoint(from, to)) {
        await this.products.save(product);
        changed += 1;
      }
    }
    return changed;
  }
}
