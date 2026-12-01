import type { SubstitutionReadPricing } from "@lfd/contracts";

/**
 * **Une proposition validée**, telle que la comptabilité la publie
 * (`accounting_adjustment_proposal`) : qui l'a proposée, qui l'a validée, et,
 * pour un remplacement d'article, le prix choisi. La fiche commande la lit
 * pour dire d'où vient un rattrapage.
 */
export interface ApprovedProposalRecord {
  readonly proposalId: string;
  readonly proposedByStaffId: string;
  readonly proposedAt: Date;
  readonly approvedByStaffId: string;
  readonly approvedAt: Date;
  /** Le prix choisi d'un remplacement ; `null` pour un autre geste. */
  readonly pricing: SubstitutionReadPricing | null;
}

/**
 * Port de **lecture** des propositions validées sous ces identifiants. Une
 * proposition qui n'est pas validée n'y est pas. Séparé de l'écriture
 * (`AdjustmentProposalRepository`) et de la liste paginée (ISP).
 */
export abstract class ApprovedProposalsReader {
  abstract approvedOf(
    proposalIds: readonly string[],
  ): Promise<ReadonlyMap<string, ApprovedProposalRecord>>;
}
