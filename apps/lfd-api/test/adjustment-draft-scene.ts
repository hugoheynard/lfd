/**
 * **La scène des brouillons de rattrapage** — les gestes de la fenêtre, par
 * leur route : lire, enregistrer, abandonner le brouillon d'un geste, et
 * engager une commande. La commande est celle de la scène du livré corrigé
 * (`remittedAccountOrder`) : passée par le vrai chemin, remise, sa ligne
 * d'encaissement ouverte.
 *
 * ⚠️ L'engagement se pose par Prisma, comme dans `delivered-supplement.e2e-spec.ts` :
 * aucune route ne solde une commande autrement sans une facture.
 */
import type { AdjustmentDraftResponse, AdjustmentDraftSavedView } from "@lfd/contracts";

import { BASE } from "./delivered-correction-scene.js";
import { jsonBody, type E2eContext } from "./e2e-harness.js";

type Agent = ReturnType<E2eContext["asSub"]>;

/** Le segment de route d'un geste qui a un brouillon. */
export type DraftRoute = "substitution" | "delivered-correction" | "supplement";

export function draftUrl(route: DraftRoute, orderId: string): string {
  return `${BASE}/orders/${orderId}/${route}/draft`;
}

/** Le `PUT` tel que la fenêtre l'envoie, sans attendre de statut. */
export function saveDraft(
  agent: Agent,
  route: DraftRoute,
  orderId: string,
  revision: number,
  payload: object,
) {
  return agent.put(draftUrl(route, orderId)).send({ revision, payload });
}

/** Le `PUT`, accepté. */
export async function savedDraft(
  agent: Agent,
  route: DraftRoute,
  orderId: string,
  revision: number,
  payload: object,
): Promise<AdjustmentDraftSavedView> {
  return jsonBody<AdjustmentDraftSavedView>(
    await saveDraft(agent, route, orderId, revision, payload).expect(200),
  );
}

/** Le brouillon vivant du geste. */
export async function draftOf(
  agent: Agent,
  route: DraftRoute,
  orderId: string,
): Promise<AdjustmentDraftResponse<unknown>> {
  return jsonBody<AdjustmentDraftResponse<unknown>>(
    await agent.get(draftUrl(route, orderId)).expect(200),
  );
}

/** « Abandonner le brouillon ». */
export async function abandonDraft(agent: Agent, route: DraftRoute, orderId: string) {
  await agent.post(`${draftUrl(route, orderId)}/abandon`).expect(204);
}

/** La commande engagée : soldée autrement par l'équipe, la règle du solde la dit engagée. */
export async function engage(ctx: E2eContext, orderId: string, staffId: string): Promise<void> {
  await ctx.prisma.orderCollection.update({
    where: { orderId },
    data: {
      state: "settled_otherwise",
      settledNote: "réglé par virement",
      settledByStaffId: staffId,
    },
  });
}
