import type { ApprovalThreshold } from "../entities/approval-threshold.js";

/** Le port du seuil d'approbation, unique pour la société. */
export abstract class ApprovalThresholdRepository {
  /** Pas réglé tant que personne ne l'a posé ; jamais `null`. */
  abstract load(): Promise<ApprovalThreshold>;

  abstract save(threshold: ApprovalThreshold): Promise<void>;
}
