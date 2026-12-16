import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import {
  articleLabeller,
  VariantClassificationReader,
  type Labelled,
} from "../../../catalogue/channels/index.js";
import {
  ReplenishmentRuleReader,
  type ReplenishmentRuleView,
} from "../domain/ports/replenishment-rule.reader.js";

export class ListReplenishmentRulesQuery {
  constructor(readonly locationId: string) {}
}

/** Les seuils en vigueur d'un point de vente, par SKU. */
@QueryHandler(ListReplenishmentRulesQuery)
export class ListReplenishmentRulesHandler implements IQueryHandler<
  ListReplenishmentRulesQuery,
  readonly Labelled<ReplenishmentRuleView>[]
> {
  constructor(
    private readonly rules: ReplenishmentRuleReader,
    private readonly catalogue: VariantClassificationReader,
  ) {}

  async execute({
    locationId,
  }: ListReplenishmentRulesQuery): Promise<readonly Labelled<ReplenishmentRuleView>[]> {
    const rules = await this.rules.at(locationId);
    return rules.map(await articleLabeller(this.catalogue, rules));
  }
}
