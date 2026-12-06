import {
  substitutionDraftPayloadSchema,
  type SubstitutionDraftLinePayload,
  type SubstitutionDraftPayload,
} from "@lfd/backoffice-contracts";

import type { GestureDocument } from "../../domain/entities/adjustment-proposal.js";
import { AdjustmentDraftForm, compactDocument } from "./adjustment-draft-form.js";

/**
 * **Le brouillon d'« Un article remplacé »** : des lignes (le remplacé, le
 * remplaçant), le prix choisi, le motif — chacun pouvant manquer.
 */
export class SubstitutionDraftForm extends AdjustmentDraftForm<"substitution"> {
  readonly gesture = "substitution";
  protected readonly schema = substitutionDraftPayloadSchema;

  documentOf(payload: SubstitutionDraftPayload): GestureDocument {
    return compactDocument({
      lines: payload.lines?.map(lineDocumentOf),
      pricing: payload.pricing,
      reasonCode: payload.reasonCode,
      reason: payload.reason,
    });
  }
}

function lineDocumentOf(line: SubstitutionDraftLinePayload): GestureDocument {
  return compactDocument({
    replaced:
      line.replaced === undefined
        ? undefined
        : compactDocument({ sku: line.replaced.sku, quantity: line.replaced.quantity }),
    replacement:
      line.replacement === undefined
        ? undefined
        : compactDocument({
            sku: line.replacement.sku,
            quantity: line.replacement.quantity,
            saleUnit: line.replacement.saleUnit,
          }),
  });
}
