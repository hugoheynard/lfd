import type { AdjustmentProposalView, WithoutMoneyRegime } from "@lfd/contracts";

import type { StaffAuthors } from "../../../../../staff/directory/domain/staff-author-directory.js";
import type { AdjustmentProposalState } from "../../domain/entities/adjustment-proposal.js";
import type { AdjustmentGestureExecutor } from "../gestures/adjustment-gesture-executor.js";

/** Ce qu'une page lit une fois pour toutes ses propositions. */
export interface ProposalPageNames {
  /** La fiche de l'appelant : la marque `mine`. */
  readonly staffUserId: string;
  readonly authors: StaffAuthors;
  /** Le nom de qui paie, par commande ; absente : aucun nom lisible. */
  readonly payerNames: ReadonlyMap<string, string>;
  /** L'enseigne du payeur de chaque commande ; absente sans enseigne. */
  readonly payerTradeNames?: ReadonlyMap<string, string>;
  /** Le régime des commandes offertes ou internes ; absente : une commande qui paie. */
  readonly withoutMoney?: ReadonlyMap<string, WithoutMoneyRegime>;
}

/**
 * Une proposition telle que « À valider » et « Mes propositions » la montrent :
 * le geste relu par son exécuteur (l'avant et l'après, le libellé du motif),
 * l'auteur, qui a décidé et le payeur nommés par les lectures de la page.
 *
 * @throws {GestureDocumentUnreadableError} @throws {GestureReasonUnknownError}
 */
export function adjustmentProposalViewOf(
  state: AdjustmentProposalState,
  executor: AdjustmentGestureExecutor,
  names: ProposalPageNames,
): AdjustmentProposalView {
  const decidedBy = state.decision?.byStaffId ?? null;
  const withoutMoney = names.withoutMoney?.get(state.orderId);
  return {
    id: state.id,
    orderId: state.orderId,
    orderReference: state.orderReference,
    act: executor.actViewOf(
      executor.readPayload(state.act.payload),
      executor.readSeen(state.act.seen),
    ),
    reasonCode: state.reasonCode,
    reasonLabel: executor.reasonLabelOf(state.reasonCode),
    reason: state.reasonText,
    payerName: names.payerNames.get(state.orderId) ?? null,
    payerTradeName: names.payerTradeNames?.get(state.orderId) ?? null,
    status: state.status,
    proposedByStaffId: state.proposedByStaffId,
    proposedByName: names.authors.nameOf(state.proposedByStaffId),
    proposedAt: state.proposedAt.toISOString(),
    mine: state.proposedByStaffId === names.staffUserId,
    executingSince: state.execution?.since.toISOString() ?? null,
    decidedByStaffId: decidedBy,
    decidedByName: names.authors.nameOf(decidedBy),
    decidedAt: state.decision?.at.toISOString() ?? null,
    decisionNote: state.decision?.note ?? null,
    failureMessage: state.decision?.failureMessage ?? null,
    adjustmentId: state.adjustmentId,
    result: state.result,
    ...(withoutMoney === undefined ? {} : { withoutMoney }),
  };
}
