import type { AdjustmentProposalStatus } from "@lfd/contracts";

/** « À valider » et « Mes propositions » (`plan-pointage-avant-facture.md`, § 29). */
export class ListAdjustmentProposalsQuery {
  constructor(
    /** La fiche de l'appelant : « Mes propositions », et la marque `mine`. */
    readonly staffUserId: string,
    readonly status: AdjustmentProposalStatus | null,
    readonly mine: boolean,
    readonly page: number,
    readonly pageSize: number,
  ) {}
}
