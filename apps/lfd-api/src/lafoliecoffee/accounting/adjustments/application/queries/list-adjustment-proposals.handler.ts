import type { AdjustmentProposalsView } from "@lfd/contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { StaffAuthorDirectory } from "../../../../../staff/directory/domain/staff-author-directory.js";
import { OrderPayerNameReader } from "../../../../orders/domain/ports/order-payer-name.reader.js";
import { AdjustmentProposalsReader } from "../../domain/ports/adjustment-proposals.reader.js";
import { WithoutMoneyRegimesReader } from "../../domain/ports/without-money-regimes.reader.js";
import { AdjustmentGestureExecutors } from "../gestures/adjustment-gesture-executors.js";
import { adjustmentProposalViewOf } from "./adjustment-proposal.view.js";
import { ListAdjustmentProposalsQuery } from "./list-adjustment-proposals.query.js";

/**
 * **Les propositions**, une page : le geste relu par son exécuteur (ce que
 * l'écran montre de l'avant et de l'après, le libellé du motif), l'auteur et
 * qui a décidé nommés en une lecture de l'annuaire, et qui paie chaque
 * commande (raison sociale, enseigne) en deux lectures du commerce — jamais
 * une par proposition.
 */
@QueryHandler(ListAdjustmentProposalsQuery)
export class ListAdjustmentProposalsHandler implements IQueryHandler<
  ListAdjustmentProposalsQuery,
  AdjustmentProposalsView
> {
  constructor(
    private readonly reader: AdjustmentProposalsReader,
    private readonly executors: AdjustmentGestureExecutors,
    private readonly authors: StaffAuthorDirectory,
    private readonly payers: OrderPayerNameReader,
    private readonly withoutMoney: WithoutMoneyRegimesReader,
  ) {}

  async execute(query: ListAdjustmentProposalsQuery): Promise<AdjustmentProposalsView> {
    const scope = {
      status: query.status,
      proposedByStaffId: query.mine ? query.staffUserId : null,
    };
    const page = await this.reader.page({
      ...scope,
      orderIds: query.search === null ? null : await this.orderIdsMatching(scope, query.search),
      page: query.page,
      pageSize: query.pageSize,
    });
    const orderIds = [...new Set(page.proposals.map((proposal) => proposal.orderId))];
    const [authors, payerNames, payerTradeNames, withoutMoney] = await Promise.all([
      this.authors.identify(
        page.proposals.flatMap((proposal) => [
          proposal.proposedByStaffId,
          proposal.decision?.byStaffId ?? null,
        ]),
      ),
      this.payers.payerNamesOf(orderIds),
      this.payers.payerTradeNamesOf(orderIds),
      this.withoutMoney.regimesAmong(orderIds),
    ]);
    const names = {
      staffUserId: query.staffUserId,
      authors,
      payerNames,
      payerTradeNames,
      withoutMoney,
    };
    return {
      proposals: page.proposals.map((proposal) =>
        adjustmentProposalViewOf(proposal, this.executors.of(proposal.act.gesture), names),
      ),
      total: page.total,
      page: query.page,
      pageSize: query.pageSize,
    };
  }

  /**
   * Les commandes dont le payeur répond à la recherche. Le nom n'est pas dans
   * la comptabilité, c'est le commerce qui le dit : les commandes du filtre,
   * nommées en une lecture, puis gardées par leur nom — avant la pagination,
   * pour que le total et les pages suivent la recherche.
   */
  private async orderIdsMatching(
    scope: {
      readonly status: ListAdjustmentProposalsQuery["status"];
      readonly proposedByStaffId: string | null;
    },
    search: string,
  ): Promise<readonly string[]> {
    const orderIds = await this.reader.orderIdsOf(scope);
    const [names, tradeNames] = await Promise.all([
      this.payers.payerNamesOf(orderIds),
      this.payers.payerTradeNamesOf(orderIds),
    ]);
    return orderIds.filter(
      (orderId) =>
        nameMatches(names.get(orderId) ?? "", search) ||
        nameMatches(tradeNames.get(orderId) ?? "", search),
    );
  }
}

/** Sans casse ni accent : « cafe » trouve « Café ». */
function nameMatches(name: string, search: string): boolean {
  const plain = (text: string): string =>
    text
      .normalize("NFD")
      .replace(/\p{Diacritic}/gu, "")
      .toLowerCase()
      .trim();
  return plain(name).includes(plain(search));
}
