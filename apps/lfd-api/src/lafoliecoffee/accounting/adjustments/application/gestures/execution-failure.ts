import {
  GestureInFlightError,
  IntentKeyReusedError,
} from "../../../../../platform/intent/intent-errors.js";
import { BusinessError, DomainError } from "../../../../../platform/shared/errors/app-error.js";
import type { AdjustmentGestureExecutor } from "./adjustment-gesture-executor.js";

/**
 * Ce qu'une erreur du geste fait de la proposition (`plan-pointage-avant-facture.md`,
 * § 30, S5) — une liste FERMÉE :
 *
 * - `in_flight`, `mismatch` : une erreur d'intention, aucune transition (B1) ;
 * - `interrupted` : une panne — une `TechnicalError`, une erreur hors du
 *   modèle, ou une erreur que l'exécuteur du geste déclare comme une
 *   interruption (le prestataire indisponible, un paiement en vol) —,
 *   `executing → pending` ;
 * - `refused` : toute autre `DomainError` ou `BusinessError` du
 *   propriétaire, `executing → failed`.
 */
export type ExecutionFailure =
  | { readonly kind: "in_flight" }
  | { readonly kind: "mismatch" }
  | { readonly kind: "interrupted" }
  | { readonly kind: "refused"; readonly message: string };

export function executionFailureOf(
  error: unknown,
  executor: AdjustmentGestureExecutor | null,
): ExecutionFailure {
  if (error instanceof GestureInFlightError) {
    return { kind: "in_flight" };
  }
  if (error instanceof IntentKeyReusedError) {
    return { kind: "mismatch" };
  }
  if (executor?.interrupts(error) === true) {
    return { kind: "interrupted" };
  }
  if (error instanceof DomainError || error instanceof BusinessError) {
    return { kind: "refused", message: error.message };
  }
  return { kind: "interrupted" };
}
