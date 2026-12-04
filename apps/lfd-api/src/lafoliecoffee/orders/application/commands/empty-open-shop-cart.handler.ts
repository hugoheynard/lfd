import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { CompanyCartEmptying } from "../../../../shop-cart/channels/commerce/index.js";
import { OpenShopCartNotFoundError } from "../../domain/errors/open-shop-cart-errors.js";
import { EmptyOpenShopCartCommand } from "./empty-open-shop-cart.command.js";

/**
 * **« Supprimer » un panier pro en cours**, vu du staff : le panier est vidé,
 * pas détruit — le client retrouve un panier vide, et le panier sort de la
 * liste des paniers en cours. Le panier seul sait lequel est pro ; le
 * commerce demande et nomme le refus.
 */
@CommandHandler(EmptyOpenShopCartCommand)
export class EmptyOpenShopCartHandler implements ICommandHandler<EmptyOpenShopCartCommand, void> {
  constructor(private readonly carts: CompanyCartEmptying) {}

  async execute(command: EmptyOpenShopCartCommand): Promise<void> {
    const emptied = await this.carts.empty(command.cartId);
    if (!emptied) {
      throw new OpenShopCartNotFoundError(command.cartId);
    }
  }
}
