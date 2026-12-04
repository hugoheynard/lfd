import {
  OpenCompanyCarts,
  type OpenCompanyCart,
} from "../../../../../shop-cart/channels/commerce/index.js";
import { InMemoryProductCatalog } from "../../../../catalog/infrastructure/in-memory-product-catalog.js";
import {
  CartOwnersReader,
  type CartCompany,
  type CartOwners,
} from "../../../domain/ports/cart-owners.reader.js";
import { ListOpenShopCartsHandler } from "../list-open-shop-carts.handler.js";

/**
 * **Les paniers pros en cours** : le panier rend ses paniers, le commerce les
 * nomme par lot — une lecture des propriétaires, une du catalogue, quelle que
 * soit la longueur de la liste. Les instants ne sont que des données rendues.
 */

class ListedCarts extends OpenCompanyCarts {
  constructor(private readonly carts: readonly OpenCompanyCart[]) {
    super();
  }

  list(): Promise<readonly OpenCompanyCart[]> {
    return Promise.resolve(this.carts);
  }
}

class KnownOwners extends CartOwnersReader {
  readonly calls: { companyIds: readonly string[]; userIds: readonly string[] }[] = [];

  constructor(
    private readonly companies: ReadonlyMap<string, CartCompany>,
    private readonly persons: ReadonlyMap<string, string>,
  ) {
    super();
  }

  ownersOf(companyIds: readonly string[], userIds: readonly string[]): Promise<CartOwners> {
    this.calls.push({ companyIds, userIds });
    return Promise.resolve({ companies: this.companies, persons: this.persons });
  }
}

class CountingCatalog extends InMemoryProductCatalog {
  resolveManyCalls = 0;

  override resolveMany(
    ...args: Parameters<InMemoryProductCatalog["resolveMany"]>
  ): ReturnType<InMemoryProductCatalog["resolveMany"]> {
    this.resolveManyCalls += 1;
    return super.resolveMany(...args);
  }
}

const SAVED_AT = new Date("2026-11-03T13:32:00.000Z");

function catalog(): CountingCatalog {
  return new CountingCatalog([
    {
      sku: "VIE-001-1",
      name: "Croissant",
      unitPriceMillicents: 1,
      vatRate: 5.5,
      family: null,
      allergens: null,
      orderTimeLimit: null,
    },
  ]);
}

describe("ListOpenShopCartsHandler", () => {
  it("nomme la société, sa référence, la personne et chaque produit", async () => {
    const owners = new KnownOwners(
      new Map([["cmp_1", { name: "Café des Halles", reference: "C-9P2X4B" }]]),
      new Map([["usr_1", "Léa Martin"]]),
    );
    const handler = new ListOpenShopCartsHandler(
      new ListedCarts([
        {
          cartId: "cart_1",
          userId: "usr_1",
          companyId: "cmp_1",
          lines: [
            { sku: "VIE-001-1", quantity: 40 },
            { sku: "PAIN-POIDS", quantity: 500, saleUnit: "weight" },
          ],
          savedAt: SAVED_AT,
        },
      ]),
      owners,
      catalog(),
    );

    expect(await handler.execute()).toEqual([
      {
        cartId: "cart_1",
        companyId: "cmp_1",
        companyName: "Café des Halles",
        companyReference: "C-9P2X4B",
        personName: "Léa Martin",
        lines: [
          { sku: "VIE-001-1", name: "Croissant", quantity: 40 },
          { sku: "PAIN-POIDS", name: null, quantity: 500, saleUnit: "weight" },
        ],
        lineCount: 2,
        savedAt: SAVED_AT.toISOString(),
      },
    ]);
  });

  it("rend null, jamais un nom inventé, pour une société ou une personne inconnue", async () => {
    const handler = new ListOpenShopCartsHandler(
      new ListedCarts([
        {
          cartId: "cart_1",
          userId: "usr_x",
          companyId: "cmp_x",
          lines: [{ sku: "VIE-001-1", quantity: 1 }],
          savedAt: SAVED_AT,
        },
      ]),
      new KnownOwners(new Map(), new Map()),
      catalog(),
    );

    const [cart] = await handler.execute();

    expect(cart?.companyName).toBeNull();
    expect(cart?.companyReference).toBeNull();
    expect(cart?.personName).toBeNull();
  });

  it("nomme toute la liste en une lecture des propriétaires et une du catalogue", async () => {
    const owners = new KnownOwners(new Map(), new Map());
    const products = catalog();
    const cart = (n: number): OpenCompanyCart => ({
      cartId: `cart_${n}`,
      userId: `usr_${n}`,
      companyId: `cmp_${n}`,
      lines: [{ sku: "VIE-001-1", quantity: n }],
      savedAt: SAVED_AT,
    });
    const handler = new ListOpenShopCartsHandler(
      new ListedCarts([cart(1), cart(2), cart(3)]),
      owners,
      products,
    );

    await handler.execute();

    expect(owners.calls).toHaveLength(1);
    expect(owners.calls[0]?.companyIds).toEqual(["cmp_1", "cmp_2", "cmp_3"]);
    expect(products.resolveManyCalls).toBe(1);
  });

  it("ne lit rien d'autre quand aucun panier n'est en cours", async () => {
    const owners = new KnownOwners(new Map(), new Map());
    const products = catalog();
    const handler = new ListOpenShopCartsHandler(new ListedCarts([]), owners, products);

    expect(await handler.execute()).toEqual([]);
    expect(owners.calls).toHaveLength(0);
    expect(products.resolveManyCalls).toBe(0);
  });
});
