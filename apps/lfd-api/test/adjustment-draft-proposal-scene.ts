/**
 * **La scène d'une proposition née d'un brouillon** — pour chaque geste à
 * articles, ce que la fenêtre fait : ranger la saisie, lire l'aperçu, puis
 * proposer avec le brouillon et la révision lue. Sur la scène du livré
 * corrigé : une commande au compte de 5 croissants, passée par le vrai
 * chemin et remise.
 */
import {
  proposeDeliveredCorrectionPayloadSchema,
  proposeDeliveredSupplementPayloadSchema,
  type AdjustmentDraftGesture,
  type AdjustmentDraftSavedView,
  type CreatedIdResponse,
} from "@lfd/contracts";

import { PROPOSE_DELIVERED_CORRECTION_GESTURE } from "../src/lafoliecoffee/accounting/adjustments/application/commands/propose-delivered-correction.handler.js";
import { PROPOSE_DELIVERED_SUPPLEMENT_GESTURE } from "../src/lafoliecoffee/accounting/adjustments/application/commands/propose-delivered-supplement.handler.js";
import { intentSubject } from "../src/platform/intent/intent-subject.js";
import { savedDraft, type DraftRoute } from "./adjustment-draft-scene.js";
import { BASE, CROISSANT, previewOf } from "./delivered-correction-scene.js";
import { supplementPreviewOf } from "./delivered-supplement-scene.js";
import { jsonBody, type E2eContext } from "./e2e-harness.js";
import { freshIntent, INTENT_KEY } from "./intent-key.js";
import {
  PAIN_AU_CHOCOLAT,
  substitutionBodyOf,
  substitutionPreviewOf,
  type SubstitutionSeed,
} from "./substitution-scene.js";

type Agent = ReturnType<E2eContext["asSub"]>;

/** Un geste à articles, tel que sa fenêtre le saisit et le propose. */
export interface DraftGestureCase {
  readonly name: string;
  readonly route: DraftRoute;
  readonly gesture: AdjustmentDraftGesture;
  /** La saisie rangée au brouillon, au schéma souple du geste. */
  readonly draft: object;
  /** Le corps de la proposition, sans brouillon, avec le `seen` de l'aperçu. */
  body(agent: Agent, orderId: string): Promise<Record<string, unknown>>;
}

/** Ce qu'un aperçu refusé dit, pour qu'un échec de scène se lise. */
function refusedPreview(preview: { readonly code: string; readonly message: string }): Error {
  return new Error(`Aperçu refusé : ${preview.code} — ${preview.message}`);
}

/** « Corriger le livré » : 4 croissants partis sur 5. */
export const CORRECTION_CASE: DraftGestureCase = {
  name: "Corriger le livré",
  route: "delivered-correction",
  gesture: "delivered_correction",
  draft: { changes: [{ sku: CROISSANT, quantity: 4 }], reasonCode: "shortfall_not_declared" },
  async body(agent, orderId) {
    const preview = await previewOf(agent, orderId, 4);
    if (preview.kind !== "correctable") {
      throw refusedPreview(preview);
    }
    return {
      departing: [{ sku: CROISSANT, quantity: 4 }],
      reasonCode: "shortfall_not_declared",
      reason: "un écrasé au fond du sac",
      seen: preview.seen,
    };
  },
};

/** « Des articles en plus » : 2 croissants et 1 pain au chocolat. */
export const SUPPLEMENT_CASE: DraftGestureCase = {
  name: "Des articles en plus",
  route: "supplement",
  gesture: "supplement",
  draft: {
    lines: [
      { sku: CROISSANT, quantity: 2, saleUnit: "piece" },
      { sku: PAIN_AU_CHOCOLAT, quantity: 1, saleUnit: "piece" },
    ],
    reasonCode: "surplus_not_declared",
  },
  async body(agent, orderId) {
    const lines = [
      { sku: CROISSANT, quantity: 2 },
      { sku: PAIN_AU_CHOCOLAT, quantity: 1 },
    ];
    const preview = await supplementPreviewOf(agent, orderId, lines);
    if (preview.kind !== "possible") {
      throw refusedPreview(preview);
    }
    return { lines, reasonCode: "surplus_not_declared", reason: "", seen: preview.seen };
  },
};

const SUBSTITUTION_SEED: SubstitutionSeed = {
  replaced: { sku: CROISSANT, quantity: 2 },
  replacement: { sku: PAIN_AU_CHOCOLAT, quantity: 2 },
  pricing: "as_ordered",
};

/** « Un article remplacé » : 2 croissants par 2 pains au chocolat. */
export const SUBSTITUTION_CASE: DraftGestureCase = {
  name: "Un article remplacé",
  route: "substitution",
  gesture: "substitution",
  draft: {
    lines: [
      {
        replaced: { sku: CROISSANT, quantity: 2 },
        replacement: { sku: PAIN_AU_CHOCOLAT, quantity: 2, saleUnit: "piece" },
      },
    ],
    pricing: "as_ordered",
    reasonCode: "substitution_not_declared",
  },
  async body(agent, orderId) {
    const preview = await substitutionPreviewOf(agent, orderId, SUBSTITUTION_SEED);
    if (preview.kind !== "possible") {
      throw refusedPreview(preview);
    }
    return {
      ...substitutionBodyOf(SUBSTITUTION_SEED),
      reasonCode: "substitution_not_declared",
      seen: preview.seen,
    };
  },
};

/** La route de proposition d'un geste. */
export function proposalUrl(gesture: DraftGestureCase, orderId: string): string {
  return `${BASE}/orders/${orderId}/${gesture.route}/proposal`;
}

/** La proposition, avec ou sans brouillon, sans attendre de statut. */
export function sendProposal(
  agent: Agent,
  gesture: DraftGestureCase,
  orderId: string,
  body: Record<string, unknown>,
  intent: string = freshIntent(),
) {
  return agent.post(proposalUrl(gesture, orderId)).set(INTENT_KEY, intent).send(body);
}

/** La saisie rangée, puis proposée avec son brouillon : ce que fait « Proposer ». */
export async function proposedFromDraft(
  agent: Agent,
  gesture: DraftGestureCase,
  orderId: string,
): Promise<{ readonly draft: AdjustmentDraftSavedView; readonly proposalId: string }> {
  const draft = await savedDraft(agent, gesture.route, orderId, 0, gesture.draft);
  const body = await gesture.body(agent, orderId);
  const response = await sendProposal(agent, gesture, orderId, {
    ...body,
    draft: { id: draft.id, revision: draft.revision },
  }).expect(201);
  return { draft, proposalId: jsonBody<CreatedIdResponse>(response).id };
}

/**
 * Le sujet qu'une proposition SANS brouillon scellait avant que la route
 * n'accepte un brouillon : le corps lu par le schéma de la route, puis les
 * champs dans l'ordre où le handler les condensait.
 */
export function subjectWithoutDraft(
  gesture: DraftGestureCase,
  orderId: string,
  body: Record<string, unknown>,
): { readonly gesture: string; readonly subject: string } {
  if (gesture.gesture === "delivered_correction") {
    const read = proposeDeliveredCorrectionPayloadSchema.parse(body);
    return {
      gesture: PROPOSE_DELIVERED_CORRECTION_GESTURE,
      subject: intentSubject(
        orderId,
        read.departing,
        read.reasonCode,
        read.reason.trim(),
        read.seen,
      ),
    };
  }
  const read = proposeDeliveredSupplementPayloadSchema.parse(body);
  return {
    gesture: PROPOSE_DELIVERED_SUPPLEMENT_GESTURE,
    subject: intentSubject(orderId, read.lines, read.reasonCode, read.reason.trim(), read.seen),
  };
}
