import {
  supplementDraftPayloadSchema,
  type SupplementDraftPayload,
} from "@lfd/backoffice-contracts";

import type { GestureDocument } from "../../domain/entities/adjustment-proposal.js";
import { AdjustmentDraftForm, compactDocument } from "./adjustment-draft-form.js";

/**
 * **Le brouillon de « Des articles en plus »** : une ligne par article — la
 * SKU, la quantité, l'unité, chacune pouvant manquer —, et le motif.
 */
export class SupplementDraftForm extends AdjustmentDraftForm<"supplement"> {
  readonly gesture = "supplement";
  protected readonly schema = supplementDraftPayloadSchema;

  documentOf(payload: SupplementDraftPayload): GestureDocument {
    return compactDocument({
      lines: payload.lines?.map((line) =>
        compactDocument({ sku: line.sku, quantity: line.quantity, saleUnit: line.saleUnit }),
      ),
      reasonCode: payload.reasonCode,
      reason: payload.reason,
    });
  }
}
