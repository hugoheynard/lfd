import { withCatalogueSnapshot } from "../../../catalog/application/catalogue-snapshot-scope.js";
import type { AdminOpenShopCartView } from "@lfd/contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { OpenCompanyCarts } from "../../../../shop-cart/channels/commerce/index.js";
import { ProductCatalogReader } from "../../../catalog/domain/ports/product-catalog.reader.js";
import { staffViewer } from "../../../catalog/domain/catalog-viewer.js";
import { CartOwnersReader } from "../../domain/ports/cart-owners.reader.js";
import { ListOpenShopCartsQuery } from "./list-open-shop-carts.query.js";

/**
 * **Les paniers pros en cours de construction** — ce que les clients
 * composent pour leur société sans l'avoir encore commandé.
 *
 * Le panier rend ses paniers par son canal ; le commerce les nomme : sociétés
 * et personnes en une lecture, produits en une autre, au tarif pro vu du
 * personnel. Ce qui n'est plus connu rend `null`, jamais un nom inventé.
 */
@QueryHandler(ListOpenShopCartsQuery)
export class ListOpenShopCartsHandler implements IQueryHandler<
  ListOpenShopCartsQuery,
  readonly AdminOpenShopCartView[]
> {
  constructor(
    private readonly carts: OpenCompanyCarts,
    private readonly owners: CartOwnersReader,
    private readonly catalog: ProductCatalogReader,
  ) {}

  /** Les noms des produits se lisent dans le catalogue en mémoire ; un article retiré rend `null`, comme en base. */
  execute(): Promise<readonly AdminOpenShopCartView[]> {
    return withCatalogueSnapshot(() => this.answer());
  }

  private async answer(): Promise<readonly AdminOpenShopCartView[]> {
    const carts = await this.carts.list();
    if (carts.length === 0) {
      return [];
    }
    const skus = [...new Set(carts.flatMap((cart) => cart.lines.map((line) => line.sku)))];
    const [owners, items] = await Promise.all([
      this.owners.ownersOf(
        carts.map((cart) => cart.companyId),
        carts.map((cart) => cart.userId),
      ),
      this.catalog.resolveMany(skus, staffViewer("pro")),
    ]);
    // Une société absente des propriétaires est supprimée (archivée) : son
    // panier ne se montre pas, comme le compte lui-même.
    return carts.flatMap((cart) => {
      const company = owners.companies.get(cart.companyId);
      if (company === undefined) {
        return [];
      }
      return [
        {
          cartId: cart.cartId,
          companyId: cart.companyId,
          companyName: company.name,
          companyReference: company.reference,
          personName: owners.persons.get(cart.userId) ?? null,
          lines: cart.lines.map((line) => ({
            sku: line.sku,
            name: items.get(line.sku)?.name ?? null,
            quantity: line.quantity,
            ...(line.saleUnit === undefined ? {} : { saleUnit: line.saleUnit }),
          })),
          lineCount: cart.lines.length,
          savedAt: cart.savedAt.toISOString(),
        },
      ];
    });
  }
}
