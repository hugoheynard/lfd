import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { ProductSkusReader } from "../../../catalogue/channels/index.js";
import { ProductWithoutVariantsError } from "../domain/errors/replenishment-errors.js";
import { ReplenishmentRuleBook } from "./replenishment-rule-book.js";

export class SetProductReplenishmentCommand {
  constructor(
    readonly locationId: string,
    readonly productId: string,
    readonly minimum: number,
    readonly target: number,
  ) {}
}

/**
 * Pose le même seuil sur toutes les déclinaisons actives d'un produit
 * (`plan-stock.md`, § 10.1). Une déclinaison ajoutée ensuite n'en a pas : on
 * le repose.
 */
@CommandHandler(SetProductReplenishmentCommand)
export class SetProductReplenishmentHandler implements ICommandHandler<
  SetProductReplenishmentCommand,
  void
> {
  constructor(
    private readonly book: ReplenishmentRuleBook,
    private readonly products: ProductSkusReader,
  ) {}

  async execute(command: SetProductReplenishmentCommand): Promise<void> {
    const { locationId, productId, minimum, target } = command;
    const skus = await this.products.activeSkusOf(productId);
    if (skus.length === 0) {
      throw new ProductWithoutVariantsError();
    }
    await this.book.set(
      locationId,
      skus.map((sku) => ({ sku, minimum, target })),
    );
  }
}
