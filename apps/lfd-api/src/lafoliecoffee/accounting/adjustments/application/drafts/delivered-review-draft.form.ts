import {
  deliveredReviewDraftPayloadSchema,
  type DeliveredReviewDraftGesturePayload,
  type DeliveredReviewDraftPayload,
  type DeliveredReviewDraftReasonPayload,
} from "@lfd/backoffice-contracts";

import type { GestureDocument } from "../../domain/entities/adjustment-proposal.js";
import { AdjustmentDraftForm, compactDocument } from "./adjustment-draft-form.js";

/**
 * **Le brouillon de « Revoir le bon remis »** (`plan-revoir-le-bon-remis.md`,
 * § 2.9) : les seuls écarts au bon remis — livrés, remplacements, articles en
 * plus, gestes commerciaux et leurs motifs propres —, le prix des remplaçants et le motif commun,
 * chacun pouvant manquer.
 */
export class DeliveredReviewDraftForm extends AdjustmentDraftForm<"delivered_review"> {
  readonly gesture = "delivered_review";
  protected readonly schema = deliveredReviewDraftPayloadSchema;

  documentOf(payload: DeliveredReviewDraftPayload): GestureDocument {
    return compactDocument({
      corrections: payload.corrections?.map((line) =>
        compactDocument({
          sku: line.sku,
          delivered: line.delivered,
          reason: reasonDocumentOf(line.reason),
        }),
      ),
      replacements: payload.replacements?.map((line) =>
        compactDocument({
          replacedSku: line.replacedSku,
          replacedQuantity: line.replacedQuantity,
          replacementSku: line.replacementSku,
          replacementQuantity: line.replacementQuantity,
          replacementSaleUnit: line.replacementSaleUnit,
          originalKept: line.originalKept,
          pricing: line.pricing,
          reason: reasonDocumentOf(line.reason),
        }),
      ),
      extras: payload.extras?.map((line) =>
        compactDocument({
          sku: line.sku,
          quantity: line.quantity,
          saleUnit: line.saleUnit,
          reason: reasonDocumentOf(line.reason),
        }),
      ),
      // Une liste vide se range : « tous les gestes retirés » n'est pas « pas touché ».
      noteGestures: payload.noteGestures?.map(gestureDocumentOf),
      movedGestureOrders: payload.movedGestureOrders,
      gestures: payload.gestures?.map(gestureDocumentOf),
      replacementPricing: payload.replacementPricing,
      reasonCode: payload.reasonCode,
      reason: payload.reason,
      takenOver: payload.takenOver?.map((draft) =>
        compactDocument({
          id: draft.id,
          revision: draft.revision,
          gesture: draft.gesture,
          updatedAt: draft.updatedAt,
        }),
      ),
    });
  }
}

function gestureDocumentOf(line: DeliveredReviewDraftGesturePayload): GestureDocument {
  return compactDocument({
    sku: line.sku,
    quantity: line.quantity,
    mode: line.mode,
    value: line.value,
    reasonCode: line.reasonCode,
    reasonNote: line.reasonNote,
  });
}

function reasonDocumentOf(
  reason: DeliveredReviewDraftReasonPayload | undefined,
): GestureDocument | undefined {
  return reason === undefined
    ? undefined
    : compactDocument({ code: reason.code, text: reason.text });
}
