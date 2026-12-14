import type { AdjustmentProposalView, OrderAdjustmentStateView } from "@lfd/contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { StaffAuthorDirectory } from "../../../../../staff/directory/domain/staff-author-directory.js";
import { OrderNotFoundError } from "../../../../orders/domain/errors/order-errors.js";
import { OrderPayerNameReader } from "../../../../orders/domain/ports/order-payer-name.reader.js";
import type { AdjustmentProposalState } from "../../domain/entities/adjustment-proposal.js";
import { AdjustmentProposalsReader } from "../../domain/ports/adjustment-proposals.reader.js";
import { LivePointagesReader } from "../../domain/ports/live-pointages.reader.js";
import { OrderReceivedOnReader } from "../../domain/ports/order-received-on.reader.js";
import { WithoutMoneyRegimesReader } from "../../domain/ports/without-money-regimes.reader.js";
import { AdjustmentGestureExecutors } from "../gestures/adjustment-gesture-executors.js";
import { LiveDrafts } from "../services/live-drafts.js";
import { adjustmentProposalViewOf } from "./adjustment-proposal.view.js";
import { GetOrderAdjustmentStateQuery } from "./get-order-adjustment-state.query.js";
import { proposalPageNamesOf } from "./proposal-page-names.js";

/**
 * Les statuts d'une proposition qui ferment les gestes : elle attend qu'on la
 * décide, ou elle a été validée et son effet n'est pas fini. Une seule vit à
 * la fois par commande (`ProposalAlreadyPendingError`).
 */
const LIVE_STATUSES = ["pending", "executing"] as const;

/**
 * **Ce que la fiche d'une commande sait de ses rattrapages** : sa date de
 * réception, son pointage, la proposition qui vit, les gestes de ses
 * brouillons vivants. La fiche en tire les gestes qu'elle offre, avec la
 * règle des gestes du pointage. Quatre lectures indépendantes, ensemble — les
 * brouillons en UNE, tous gestes lus ; une cinquième nomme la proposition
 * quand il y en a une. Elle n'écrit rien.
 *
 * @throws {OrderNotFoundError} aucune commande sous cet identifiant.
 */
@QueryHandler(GetOrderAdjustmentStateQuery)
export class GetOrderAdjustmentStateHandler implements IQueryHandler<
  GetOrderAdjustmentStateQuery,
  OrderAdjustmentStateView
> {
  constructor(
    private readonly received: OrderReceivedOnReader,
    private readonly pointages: LivePointagesReader,
    private readonly proposals: AdjustmentProposalsReader,
    private readonly executors: AdjustmentGestureExecutors,
    private readonly authors: StaffAuthorDirectory,
    private readonly payers: OrderPayerNameReader,
    private readonly withoutMoney: WithoutMoneyRegimesReader,
    private readonly drafts: LiveDrafts,
  ) {}

  async execute(query: GetOrderAdjustmentStateQuery): Promise<OrderAdjustmentStateView> {
    const { orderId } = query;
    const [receivedOn, live, proposal, drafted] = await Promise.all([
      this.received.receivedOn(orderId),
      this.pointages.liveOf([orderId]),
      this.liveProposalOf(orderId),
      this.drafts.gesturesAmong([orderId]),
    ]);
    if (receivedOn === undefined) {
      throw new OrderNotFoundError(orderId);
    }
    return {
      orderId,
      receivedOn,
      pointed: live.length > 0,
      pendingProposal: proposal === null ? null : await this.viewOf(proposal, query.staffUserId),
      draftGestures: drafted.get(orderId) ?? [],
    };
  }

  private async liveProposalOf(orderId: string): Promise<AdjustmentProposalState | null> {
    const pages = await Promise.all(
      LIVE_STATUSES.map((status) =>
        this.proposals.page({
          status,
          proposedByStaffId: null,
          orderIds: [orderId],
          page: 1,
          pageSize: 1,
        }),
      ),
    );
    return pages.flatMap((page) => page.proposals)[0] ?? null;
  }

  private async viewOf(
    proposal: AdjustmentProposalState,
    staffUserId: string,
  ): Promise<AdjustmentProposalView> {
    const names = await proposalPageNamesOf(
      { authors: this.authors, payers: this.payers, withoutMoney: this.withoutMoney },
      [proposal],
      staffUserId,
    );
    return adjustmentProposalViewOf(proposal, this.executors.of(proposal.act.gesture), names);
  }
}
