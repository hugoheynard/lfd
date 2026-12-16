import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { SellableVariantsReader } from "../../../catalogue/channels/index.js";
import { UnknownReplenishmentSkuError } from "../domain/errors/replenishment-errors.js";
import { ReplenishmentRuleBook, type LevelsOfSku } from "./replenishment-rule-book.js";

export class SetReplenishmentRulesCommand {
  constructor(
    readonly locationId: string,
    readonly lines: readonly LevelsOfSku[],
  ) {}
}

/** Pose des seuils SKU par SKU — une courbe de tailles (`plan-stock.md`, § 10.1). */
@CommandHandler(SetReplenishmentRulesCommand)
export class SetReplenishmentRulesHandler implements ICommandHandler<
  SetReplenishmentRulesCommand,
  void
> {
  constructor(
    private readonly book: ReplenishmentRuleBook,
    private readonly variants: SellableVariantsReader,
  ) {}

  async execute({ locationId, lines }: SetReplenishmentRulesCommand): Promise<void> {
    const skus = lines.map(({ sku }) => sku);
    const known = await this.variants.sellabilityOf(skus);
    const unknown = skus.filter((sku) => !known.has(sku));
    if (unknown.length > 0) {
      throw new UnknownReplenishmentSkuError(unknown);
    }
    await this.book.set(locationId, lines);
  }
}
