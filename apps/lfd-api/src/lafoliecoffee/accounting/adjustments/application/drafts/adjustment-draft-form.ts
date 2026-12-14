import type {
  DeliveredCorrectionDraftPayload,
  SubstitutionDraftPayload,
  SupplementDraftPayload,
} from "@lfd/backoffice-contracts";
import type { z } from "zod";

import type { DeliveredReviewDraftPayload } from "./delivered-review-draft.schema.js";

import type { AdjustmentDraftGesture } from "../../domain/entities/adjustment-draft.js";
import type { GestureDocument, GestureValue } from "../../domain/entities/adjustment-proposal.js";
import { GestureDocumentUnreadableError } from "../gestures/adjustment-gesture-executor.js";

/**
 * La saisie d'un brouillon, par geste : ce que le schéma souple du geste
 * (contrats) laisse passer. Un geste du CHECK absent d'ici ne compile pas.
 */
export interface AdjustmentDraftPayloads {
  readonly substitution: SubstitutionDraftPayload;
  readonly delivered_correction: DeliveredCorrectionDraftPayload;
  readonly supplement: SupplementDraftPayload;
  readonly delivered_review: DeliveredReviewDraftPayload;
}

/** La saisie d'un brouillon, quel que soit son geste. */
export type AdjustmentDraftPayload = AdjustmentDraftPayloads[AdjustmentDraftGesture];

/**
 * **La forme du brouillon d'un geste** : ce que le brouillon sait de la
 * saisie de ce geste, sans la juger — la ranger (`documentOf`) et la relire
 * (`payloadOf`). Chaque geste à articles est une classe, rangée dans le
 * registre (`AdjustmentDraftForms`) par la composition ; les commandes
 * et la lecture du brouillon ne changent pas quand un geste s'ajoute.
 *
 * Le brouillon range ce qui a été tapé, rien de plus : un champ absent reste
 * absent, et seul l'aperçu du geste juge la saisie.
 */
export abstract class AdjustmentDraftForm<
  G extends AdjustmentDraftGesture = AdjustmentDraftGesture,
> {
  /** La valeur du CHECK `accounting_adjustment_draft_gesture_known`. */
  abstract readonly gesture: G;
  /** Le schéma SOUPLE du geste : tout champ peut manquer, aucun n'est mal formé. */
  protected abstract readonly schema: z.ZodType<AdjustmentDraftPayloads[G]>;

  /** La saisie → le document rangé, ses seuls champs présents. */
  abstract documentOf(payload: AdjustmentDraftPayloads[G]): GestureDocument;

  /**
   * Le document rangé → la saisie, relue par le schéma souple.
   *
   * @throws {GestureDocumentUnreadableError} la forme ne tient plus.
   */
  payloadOf(document: GestureDocument): AdjustmentDraftPayloads[G] {
    const parsed = this.schema.safeParse(document);
    if (!parsed.success) {
      throw new GestureDocumentUnreadableError(this.gesture, "payload", parsed.error);
    }
    return parsed.data;
  }
}

/** Les seules entrées présentes : un champ absent de la saisie l'est aussi du document. */
export function compactDocument(
  entries: Readonly<Record<string, GestureValue | undefined>>,
): GestureDocument {
  const document: Record<string, GestureValue> = {};
  for (const [key, value] of Object.entries(entries)) {
    if (value !== undefined) {
      document[key] = value;
    }
  }
  return document;
}
