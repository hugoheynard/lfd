import type { CommitmentTiming } from "@lfd/contracts";

import type { InvoiceBudgetCommitment } from "../../../../invoicing/invoice/domain/value-objects/invoice-budget-commitment.js";
import { blockerOfRefusal, type InvoiceIssuanceBlocker } from "./invoice-issuance-blockers.js";
import {
  publicCommitmentRefusals,
  type PayerCommitmentRequirement,
} from "../../../../invoicing/invoice/domain/services/invoice-request-refusals.js";

export type { PayerCommitmentRequirement } from "../../../../invoicing/invoice/domain/services/invoice-request-refusals.js";

/**
 * La fiche Chorus d'un payeur public telle que la clôture la lit : ce qu'elle
 * exige, et **quand le numéro arrive** (plan `plan-clients-publics-chorus.md`,
 * § 6 sexies, v5 B4). En `on_period_quote`, la clôture range les commandes
 * sans numéro dans un devis (`splitForPeriodQuotes`) au lieu d'en émettre la
 * facture : le filet ci-dessous ne les juge donc jamais.
 */
export interface PayerCommitmentSheet extends PayerCommitmentRequirement {
  readonly timing: CommitmentTiming;
}

/** **Le filet de l'engagement à l'émission**, dit avec sa phrase (`publicCommitmentRefusals`). */
export function publicCommitmentBlockers(
  payerName: string,
  requirement: PayerCommitmentRequirement | null,
  commitment: InvoiceBudgetCommitment | null,
  orderReferences: readonly string[],
): readonly InvoiceIssuanceBlocker[] {
  return publicCommitmentRefusals(payerName, requirement, commitment, orderReferences).map(
    blockerOfRefusal,
  );
}
