import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import {
  articleLabeller,
  VariantClassificationReader,
  type Labelled,
} from "../../../../catalogue/channels/index.js";
import { reliabilityOf, type Reliability } from "../../forecast/domain/services/sales-velocity.js";
import {
  purchaseGroups,
  type ProposedOrder,
  type ProposedOrderLine,
} from "../domain/services/purchase-groups.js";
import {
  PurchaseNeedsBoard,
  type UndeterminedArticle,
  type UndeterminedProduct,
} from "./purchase-needs.js";

/** Un article proposé ; `reliability` à `null` : le besoin vient du plan, pas des ventes. */
export type ProposalLineView = Labelled<
  ProposedOrderLine & { readonly reliability: Reliability | null }
>;

/** Une commande proposée ; sans fournisseur ou sans entrepôt, il reste à le choisir. */
export interface ProposedOrderView extends Pick<ProposedOrder, "supplier" | "warehouse" | "loose"> {
  readonly packs: readonly {
    readonly packId: string;
    readonly reference: string;
    readonly packCount: number;
    readonly pieces: number;
  }[];
  readonly lines: readonly ProposalLineView[];
}

export interface PurchaseProposalView {
  /** `null` : les permanents, à leur vitesse de vente. */
  readonly seasonId: string | null;
  readonly orders: readonly ProposedOrderView[];
  readonly undeterminedArticles: readonly Labelled<UndeterminedArticle>[];
  readonly undeterminedProducts: readonly UndeterminedProduct[];
  readonly truncated: boolean;
}

export class GetPurchaseProposalQuery {
  constructor(readonly seasonId: string | null) {}
}

/**
 * **Ce qu'on devrait commander**, par fournisseur et par entrepôt
 * (`plan-stock.md`, § 10.3), recalculé à chaque lecture : rien n'est gardé,
 * rien ne se commande seul. Ce qu'on ne sait pas calculer est dit, pas estimé.
 */
@QueryHandler(GetPurchaseProposalQuery)
export class GetPurchaseProposalHandler implements IQueryHandler<
  GetPurchaseProposalQuery,
  PurchaseProposalView
> {
  constructor(
    private readonly board: PurchaseNeedsBoard,
    private readonly catalogue: VariantClassificationReader,
  ) {}

  async execute({ seasonId }: GetPurchaseProposalQuery): Promise<PurchaseProposalView> {
    const found = await this.board.of(seasonId, null);
    const orders = purchaseGroups(found.needs, found.packs);
    const label = await articleLabeller(this.catalogue, [
      ...orders.flatMap(({ lines }) => lines),
      ...found.undeterminedArticles,
    ]);
    return {
      seasonId,
      orders: orders.map(({ packs, lines, ...order }) => ({
        ...order,
        packs: packs.map(({ pack, packCount }) => ({
          ...{ packId: pack.packId, reference: pack.reference, packCount },
          pieces: pack.lines.reduce((sum, { pieces }) => sum + pieces, 0) * packCount,
        })),
        lines: lines.map((line) => label({ ...line, reliability: reliabilityFor(line) })),
      })),
      undeterminedArticles: found.undeterminedArticles.map(label),
      undeterminedProducts: found.undeterminedProducts,
      truncated: found.truncated,
    };
  }
}

function reliabilityFor({ basis }: ProposedOrderLine): Reliability | null {
  return basis?.kind === "permanent" ? reliabilityOf(basis.observedWeeks) : null;
}
