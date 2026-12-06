import type { StaffAuthorDirectory } from "../../../../../staff/directory/domain/staff-author-directory.js";
import type { OrderPayerNameReader } from "../../../../orders/domain/ports/order-payer-name.reader.js";
import type { AdjustmentProposalState } from "../../domain/entities/adjustment-proposal.js";
import type { WithoutMoneyRegimesReader } from "../../domain/ports/without-money-regimes.reader.js";
import type { ProposalPageNames } from "./adjustment-proposal.view.js";

/** Les lectures qui nomment des propositions. */
export interface ProposalNameReaders {
  readonly authors: StaffAuthorDirectory;
  readonly payers: OrderPayerNameReader;
  readonly withoutMoney: WithoutMoneyRegimesReader;
}

/**
 * **Les noms d'un lot de propositions, en une passe** : l'auteur et qui a
 * décidé, le payeur et son enseigne, le régime des commandes sans argent.
 * Partagé par la liste des propositions et l'état d'une commande, pour qu'une
 * proposition se lise pareil sur les deux écrans.
 */
export async function proposalPageNamesOf(
  readers: ProposalNameReaders,
  proposals: readonly AdjustmentProposalState[],
  staffUserId: string,
): Promise<ProposalPageNames> {
  const orderIds = [...new Set(proposals.map((proposal) => proposal.orderId))];
  const [authors, payerNames, payerTradeNames, withoutMoney] = await Promise.all([
    readers.authors.identify(
      proposals.flatMap((proposal) => [
        proposal.proposedByStaffId,
        proposal.decision?.byStaffId ?? null,
      ]),
    ),
    readers.payers.payerNamesOf(orderIds),
    readers.payers.payerTradeNamesOf(orderIds),
    readers.withoutMoney.regimesAmong(orderIds),
  ]);
  return { staffUserId, authors, payerNames, payerTradeNames, withoutMoney };
}
