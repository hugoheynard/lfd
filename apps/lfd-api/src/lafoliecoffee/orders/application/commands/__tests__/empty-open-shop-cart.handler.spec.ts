import { CompanyCartEmptying } from "../../../../../shop-cart/channels/commerce/index.js";
import { OpenShopCartNotFoundError } from "../../../domain/errors/open-shop-cart-errors.js";
import { EmptyOpenShopCartCommand } from "../empty-open-shop-cart.command.js";
import { EmptyOpenShopCartHandler } from "../empty-open-shop-cart.handler.js";

/** Le panier ne connaît que les paniers pros qu'on lui donne, et note ce qu'il vide. */
class KnownCompanyCarts extends CompanyCartEmptying {
  readonly emptied: string[] = [];

  constructor(private readonly companyCartIds: readonly string[]) {
    super();
  }

  empty(cartId: string): Promise<boolean> {
    if (!this.companyCartIds.includes(cartId)) {
      return Promise.resolve(false);
    }
    this.emptied.push(cartId);
    return Promise.resolve(true);
  }
}

describe("EmptyOpenShopCartHandler", () => {
  it("vide le panier pro visé, et lui seul", async () => {
    const carts = new KnownCompanyCarts(["cart-pro", "cart-autre"]);

    await new EmptyOpenShopCartHandler(carts).execute(new EmptyOpenShopCartCommand("cart-pro"));

    expect(carts.emptied).toEqual(["cart-pro"]);
  });

  it("refuse en 404 un panier inconnu ou personnel, en le nommant", async () => {
    const carts = new KnownCompanyCarts(["cart-pro"]);

    const refusal = new EmptyOpenShopCartHandler(carts).execute(
      new EmptyOpenShopCartCommand("cart-perso"),
    );

    await expect(refusal).rejects.toBeInstanceOf(OpenShopCartNotFoundError);
    await expect(refusal).rejects.toMatchObject({ cartId: "cart-perso" });
    expect(carts.emptied).toEqual([]);
  });
});
