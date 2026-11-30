/**
 * **La scène du remplacement d'un article** (`le-pointage-et-les-rattrapages.md`, partie 7) — sur la scène du livré corrigé : une commande au compte
 * passée par le vrai chemin, remise par la commande du commerce, puis un
 * article remplacé par la vraie validation à deux.
 */
import {
  type CreatedIdResponse,
  type SubstitutionPreviewView,
  type SubstitutionPricing,
  type SubstitutionSeenView,
} from "@lfd/contracts";

import { BASE } from "./delivered-correction-scene.js";
import { jsonBody, type E2eContext } from "./e2e-harness.js";
import { freshIntent, INTENT_KEY } from "./intent-key.js";

type Agent = ReturnType<E2eContext["asSub"]>;

/** Le pain au chocolat du semis, 2,20 € HT : plus cher que le croissant. */
export const PAIN_AU_CHOCOLAT = "VIE-002-1";
/** La baguette artisane du semis, 1,80 € HT : moins chère que le croissant. */
export const BAGUETTE_ARTISANE = "PAI-002-1";

/** L'article remplacé, le remplaçant, en pièces, et le prix choisi. */
export interface SubstitutionSeed {
  readonly replaced: { readonly sku: string; readonly quantity: number };
  readonly replacement: { readonly sku: string; readonly quantity: number };
  readonly pricing: SubstitutionPricing;
}

/** Plusieurs lignes remplacées en un geste, et le prix. */
export interface SubstitutionLinesSeed {
  readonly lines: readonly Omit<SubstitutionSeed, "pricing">[];
  readonly pricing: SubstitutionPricing;
}

/** Le corps de la saisie : ses lignes, et le prix. */
export function substitutionBodyOf(seed: SubstitutionSeed | SubstitutionLinesSeed) {
  return {
    lines:
      "lines" in seed
        ? seed.lines.map(({ replaced, replacement }) => ({ replaced, replacement }))
        : [{ replaced: seed.replaced, replacement: seed.replacement }],
    pricing: seed.pricing,
  };
}

/** L'aperçu du remplacement, tel que l'écran l'appelle. */
export async function substitutionPreviewOf(
  agent: Agent,
  orderId: string,
  articles: SubstitutionSeed | SubstitutionLinesSeed,
): Promise<SubstitutionPreviewView> {
  return jsonBody<SubstitutionPreviewView>(
    await agent
      .post(`${BASE}/orders/${orderId}/substitution/preview`)
      .send(substitutionBodyOf(articles))
      .expect(200),
  );
}

/** L'aperçu, puis la proposition avec le `seen` qu'il a montré. */
export async function proposeSubstitution(
  agent: Agent,
  orderId: string,
  articles: SubstitutionSeed | SubstitutionLinesSeed,
): Promise<{ readonly proposalId: string; readonly seen: SubstitutionSeenView }> {
  const preview = await substitutionPreviewOf(agent, orderId, articles);
  if (preview.kind !== "possible") {
    throw new Error(`Aperçu refusé : ${preview.code} — ${preview.message}`);
  }
  const response = await agent
    .post(`${BASE}/orders/${orderId}/substitution/proposal`)
    .set(INTENT_KEY, freshIntent())
    .send({
      ...substitutionBodyOf(articles),
      reasonCode: "substitution_not_declared",
      reason: "plus de croissants",
      seen: preview.seen,
    })
    .expect(201);
  return { proposalId: jsonBody<CreatedIdResponse>(response).id, seen: preview.seen };
}
