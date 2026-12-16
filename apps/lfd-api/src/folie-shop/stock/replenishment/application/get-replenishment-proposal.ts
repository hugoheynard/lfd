import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import {
  articleLabeller,
  VariantClassificationReader,
  type Labelled,
} from "../../../catalogue/channels/index.js";
import { ReplenishmentNeedsReader } from "../domain/ports/replenishment-needs.reader.js";
import {
  proposeReplenishment,
  type ProposedLine,
  type ProposedRoute,
  type UnmetNeed,
} from "../domain/services/replenishment-proposal.js";

export class GetReplenishmentProposalQuery {}

export interface ReplenishmentProposalView {
  readonly routes: readonly (Omit<ProposedRoute, "lines"> & {
    readonly lines: readonly Labelled<ProposedLine>[];
  })[];
  readonly unmet: readonly Labelled<UnmetNeed>[];
  /** D'autres articles attendent au-delà de ceux-ci. */
  readonly truncated: boolean;
}

/**
 * **Ce qu'il faudrait envoyer aux points de vente** (`plan-stock.md`,
 * § 10.1), par trajet, recalculé à chaque lecture : rien n'est gardé, rien ne
 * part seul.
 */
@QueryHandler(GetReplenishmentProposalQuery)
export class GetReplenishmentProposalHandler implements IQueryHandler<
  GetReplenishmentProposalQuery,
  ReplenishmentProposalView
> {
  constructor(
    private readonly needs: ReplenishmentNeedsReader,
    private readonly catalogue: VariantClassificationReader,
  ) {}

  async execute(): Promise<ReplenishmentProposalView> {
    const { short, offers, truncated } = await this.needs.read();
    const { routes, unmet } = proposeReplenishment(short, offers);
    const label = await articleLabeller(this.catalogue, short);
    return {
      routes: routes.map((route) => ({ ...route, lines: route.lines.map(label) })),
      unmet: unmet.map(label),
      truncated,
    };
  }
}
