import {
  substitutionDraftPayloadSchema,
  type SubstitutionDraftLinePayload,
  type SubstitutionDraftPayload,
} from "@lfd/contracts";

import type { GestureDocument, GestureValue } from "../../domain/entities/adjustment-proposal.js";
import { GestureDocumentUnreadableError } from "../gestures/adjustment-gesture-executor.js";

/** Le geste du brouillon, au CHECK de la table. */
export const SUBSTITUTION_DRAFT_GESTURE = "substitution";

/**
 * La saisie du brouillon → le document rangé. Un champ absent reste absent :
 * le brouillon range ce qui a été tapé, rien de plus.
 */
export function draftDocumentOf(payload: SubstitutionDraftPayload): GestureDocument {
  return compact({
    lines: payload.lines?.map(lineDocumentOf),
    pricing: payload.pricing,
    reasonCode: payload.reasonCode,
    reason: payload.reason,
  });
}

/**
 * Le document rangé → la saisie, relue par le schéma souple.
 *
 * @throws {GestureDocumentUnreadableError} la forme ne tient plus.
 */
export function draftPayloadOf(document: GestureDocument): SubstitutionDraftPayload {
  const parsed = substitutionDraftPayloadSchema.safeParse(document);
  if (!parsed.success) {
    throw new GestureDocumentUnreadableError(SUBSTITUTION_DRAFT_GESTURE, "payload", parsed.error);
  }
  return parsed.data;
}

function lineDocumentOf(line: SubstitutionDraftLinePayload): GestureDocument {
  return compact({
    replaced:
      line.replaced === undefined
        ? undefined
        : compact({ sku: line.replaced.sku, quantity: line.replaced.quantity }),
    replacement:
      line.replacement === undefined
        ? undefined
        : compact({
            sku: line.replacement.sku,
            quantity: line.replacement.quantity,
            saleUnit: line.replacement.saleUnit,
          }),
  });
}

/** Les seules entrées présentes. */
function compact(entries: Readonly<Record<string, GestureValue | undefined>>): GestureDocument {
  const document: Record<string, GestureValue> = {};
  for (const [key, value] of Object.entries(entries)) {
    if (value !== undefined) {
      document[key] = value;
    }
  }
  return document;
}
