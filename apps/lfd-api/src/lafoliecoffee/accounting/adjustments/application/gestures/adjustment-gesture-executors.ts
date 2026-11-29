import { TechnicalError } from "../../../../../platform/shared/errors/app-error.js";
import type { AdjustmentGestureExecutor } from "./adjustment-gesture-executor.js";

/** Un geste que le registre ne connaît pas : une proposition rangée pour un exécuteur retiré. */
export class UnknownAdjustmentGestureError extends TechnicalError {
  constructor(gesture: string) {
    super(
      "accounting.proposal.gesture_unknown",
      `Aucun exécuteur ne sait faire le geste « ${gesture} » : rien n'a été fait. Signalez ce cas à l'équipe technique.`,
    );
  }
}

/** Deux exécuteurs déclarent le même geste : la composition est fausse. */
export class DuplicateAdjustmentGestureError extends TechnicalError {
  constructor(gesture: string) {
    super(
      "accounting.proposal.gesture_duplicate",
      `Deux exécuteurs déclarent le geste « ${gesture} » : la composition des rattrapages est fausse.`,
    );
  }
}

/**
 * **Le registre des gestes validés à deux** — construit par la composition
 * (`accounting-adjustments.providers.ts`) avec la liste des exécuteurs. La
 * proposition et la validation y cherchent l'exécuteur du geste de la
 * proposition : un geste neuf s'ajoute par sa classe et sa ligne dans la
 * liste, sans toucher la validation.
 */
export class AdjustmentGestureExecutors {
  private readonly byGesture: ReadonlyMap<string, AdjustmentGestureExecutor>;

  /** @throws {DuplicateAdjustmentGestureError} deux exécuteurs pour un geste. */
  constructor(executors: readonly AdjustmentGestureExecutor[]) {
    const byGesture = new Map<string, AdjustmentGestureExecutor>();
    for (const executor of executors) {
      if (byGesture.has(executor.gesture)) {
        throw new DuplicateAdjustmentGestureError(executor.gesture);
      }
      byGesture.set(executor.gesture, executor);
    }
    this.byGesture = byGesture;
  }

  /** @throws {UnknownAdjustmentGestureError} aucun exécuteur pour ce geste. */
  of(gesture: string): AdjustmentGestureExecutor {
    const executor = this.byGesture.get(gesture);
    if (executor === undefined) {
      throw new UnknownAdjustmentGestureError(gesture);
    }
    return executor;
  }
}
