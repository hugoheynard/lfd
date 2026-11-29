import type { AdjustmentProposalStatus } from "@lfd/contracts";

import type { AdjustmentProposalState } from "../entities/adjustment-proposal.js";

/** Le filtre de la liste : un sort, et les propositions d'une personne. */
export interface ProposalsFilter {
  readonly status: AdjustmentProposalStatus | null;
  /** La fiche staff dont on veut les propositions ; `null` : toutes. */
  readonly proposedByStaffId: string | null;
  readonly page: number;
  readonly pageSize: number;
}

/** Une page de propositions, et le total du filtre. */
export interface ProposalsPage {
  readonly proposals: readonly AdjustmentProposalState[];
  readonly total: number;
}

/**
 * **Les propositions, en lecture** — « À valider » et « Mes propositions ».
 * Lecture du staff, sans mur de société : les rattrapages couvrent toutes les
 * clientèles.
 */
export abstract class AdjustmentProposalsReader {
  /** De la plus récente à la plus ancienne. */
  abstract page(filter: ProposalsFilter): Promise<ProposalsPage>;
}
