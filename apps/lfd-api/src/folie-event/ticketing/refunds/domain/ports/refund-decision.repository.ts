import type { RefundDecision } from "../refund-decision.js";

/**
 * **Les décisions de remboursement, en écriture** (`plan-e5.md`, § 6.1), dans
 * la transaction du geste. Une décision ne s'écrit qu'une fois et ne change
 * plus (déclencheur) : le port n'a pas de `save`.
 */
export abstract class RefundDecisionRepository {
  /** La décision et ses lignes ; un billet déjà rendu fait échouer la transaction. */
  abstract add(decision: RefundDecision): Promise<void>;
}
