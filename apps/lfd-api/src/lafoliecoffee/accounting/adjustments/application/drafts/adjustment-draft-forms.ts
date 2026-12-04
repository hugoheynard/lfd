import { TechnicalError } from "../../../../../platform/shared/errors/app-error.js";
import type { AdjustmentDraftForm } from "./adjustment-draft-form.js";

/** Un geste dont le registre ne connaît pas la forme : une route branchée sans sa forme. */
export class UnknownAdjustmentDraftGestureError extends TechnicalError {
  constructor(gesture: string) {
    super(
      "accounting.draft.gesture_unknown",
      `Aucune forme de brouillon ne sait lire le geste « ${gesture} » : rien n'a été fait. Signalez ce cas à l'équipe technique.`,
    );
  }
}

/** Deux formes déclarent le même geste : la composition est fausse. */
export class DuplicateAdjustmentDraftFormError extends TechnicalError {
  constructor(gesture: string) {
    super(
      "accounting.draft.gesture_duplicate",
      `Deux formes de brouillon déclarent le geste « ${gesture} » : la composition des rattrapages est fausse.`,
    );
  }
}

/**
 * **Le registre des formes de brouillon** — construit par la composition
 * (`accounting-adjustments.providers.ts`) avec la liste des formes, sur le
 * modèle des exécuteurs (`AdjustmentGestureExecutors`). Les commandes et la
 * lecture du brouillon y cherchent la forme du geste : un geste neuf
 * s'ajoute par sa classe et sa ligne dans la liste.
 */
export class AdjustmentDraftForms {
  private readonly byGesture: ReadonlyMap<string, AdjustmentDraftForm>;

  /** @throws {DuplicateAdjustmentDraftFormError} deux formes pour un geste. */
  constructor(forms: readonly AdjustmentDraftForm[]) {
    const byGesture = new Map<string, AdjustmentDraftForm>();
    for (const form of forms) {
      if (byGesture.has(form.gesture)) {
        throw new DuplicateAdjustmentDraftFormError(form.gesture);
      }
      byGesture.set(form.gesture, form);
    }
    this.byGesture = byGesture;
  }

  /** @throws {UnknownAdjustmentDraftGestureError} aucune forme pour ce geste. */
  of(gesture: string): AdjustmentDraftForm {
    const form = this.byGesture.get(gesture);
    if (form === undefined) {
      throw new UnknownAdjustmentDraftGestureError(gesture);
    }
    return form;
  }
}
