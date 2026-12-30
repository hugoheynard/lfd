import type { PaymentMandate, ReplacedMandateProof } from "../entities/payment-mandate.js";

/** Qui a remplacé la pièce, quand et pourquoi. */
export interface ProofCorrectionTrace {
  readonly staffUserId: string;
  readonly at: Date;
  readonly reason: string;
}

/**
 * Écrit la **correction de la pièce d'un mandat actif** : la pièce et la date
 * neuves, et l'ancienne pièce à l'archive. Un port à part du dépôt : c'est le
 * seul geste qui touche la pièce d'un actif.
 *
 * À appeler dans l'unité de travail du geste.
 */
export abstract class MandateProofCorrections {
  /**
   * @throws {MandateProofChangedError} le mandat n'est plus actif, ou ne porte
   *   plus la pièce remplacée : rien n'est écrit.
   */
  abstract record(
    mandate: PaymentMandate,
    replaced: ReplacedMandateProof,
    trace: ProofCorrectionTrace,
  ): Promise<void>;
}
