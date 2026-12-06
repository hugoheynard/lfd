import {
  deliveredCorrectionDraftPayloadSchema,
  type DeliveredCorrectionDraftPayload,
} from "@lfd/backoffice-contracts";

import type { GestureDocument } from "../../domain/entities/adjustment-proposal.js";
import { AdjustmentDraftForm, compactDocument } from "./adjustment-draft-form.js";

/**
 * **Le brouillon de « Corriger le livré »** : les ÉCARTS au bon remis, pas la
 * grille entière. Un article absent est « comme le bon » ; un champ vidé
 * reste `null` dans le document, distinct d'un article absent.
 */
export class DeliveredCorrectionDraftForm extends AdjustmentDraftForm<"delivered_correction"> {
  readonly gesture = "delivered_correction";
  protected readonly schema = deliveredCorrectionDraftPayloadSchema;

  documentOf(payload: DeliveredCorrectionDraftPayload): GestureDocument {
    return compactDocument({
      changes: payload.changes?.map(({ sku, quantity }) => ({ sku, quantity })),
      reasonCode: payload.reasonCode,
      reason: payload.reason,
    });
  }
}
