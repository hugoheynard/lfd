import { blockerOfRefusal, type InvoiceIssuanceBlocker } from "./invoice-issuance-blockers.js";
import {
  publicPayerMeansRefusals,
  type InvoiceBuyerFacts,
  type InvoiceSettlementKind,
} from "../../../../invoicing/invoice/domain/services/invoice-request-refusals.js";

export type { InvoiceSettlementKind } from "../../../../invoicing/invoice/domain/services/invoice-request-refusals.js";

/**
 * **Une facture publique ne s'émet jamais au prélèvement**, dit avec sa
 * phrase : le refus est jugé par `publicPayerMeansRefusals`.
 */
export function publicPayerMeansBlockers(
  buyer: Pick<InvoiceBuyerFacts, "name" | "legalForm"> | null,
  settlement: InvoiceSettlementKind,
): readonly InvoiceIssuanceBlocker[] {
  return publicPayerMeansRefusals(buyer, settlement).map(blockerOfRefusal);
}
