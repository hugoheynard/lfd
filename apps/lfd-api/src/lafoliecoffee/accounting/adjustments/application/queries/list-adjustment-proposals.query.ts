import type { AdjustmentProposalStatus } from "@lfd/contracts";

/** « À valider » et « Mes propositions » (`le-pointage-et-les-rattrapages.md`). */
export class ListAdjustmentProposalsQuery {
  constructor(
    /** La fiche de l'appelant : « Mes propositions », et la marque `mine`. */
    readonly staffUserId: string,
    readonly status: AdjustmentProposalStatus | null,
    readonly mine: boolean,
    readonly page: number,
    readonly pageSize: number,
    /** Le client cherché ; `null` : tous. */
    readonly search: string | null = null,
  ) {}
}
