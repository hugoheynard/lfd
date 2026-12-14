/**
 * La scène des e2e de **« Revoir le bon remis »**
 * (`documentation/comptabilite/facturation/plan-revoir-le-bon-remis.md`) :
 * l'aperçu et la proposition tels que le panneau les appelle, la revue
 * validée par une autre personne, et la facture du mois lue et calculée par
 * le code même de la facture.
 */
import type { CreatedIdResponse, DeliveredReviewPreviewView } from "@lfd/contracts";

import { MonthlyInvoicingReader } from "../src/lafoliecoffee/accounting/domain/ports/monthly-invoicing.reader.js";
import { simulateInvoiceDossier } from "../src/lafoliecoffee/accounting/domain/services/invoice-dossier.js";
import { approve, BASE, team } from "./delivered-correction-scene.js";
import { supplementStateOf } from "./delivered-supplement-scene.js";
import { jsonBody, type E2eContext } from "./e2e-harness.js";
import { freshIntent, INTENT_KEY } from "./intent-key.js";

type Agent = ReturnType<E2eContext["asSub"]>;

const DAY_MS = 24 * 60 * 60 * 1000;

/** L'aperçu de la revue, tel que le panneau l'appelle. */
export async function reviewPreviewOf(
  agent: Agent,
  orderId: string,
  review: object,
): Promise<DeliveredReviewPreviewView> {
  return jsonBody<DeliveredReviewPreviewView>(
    await agent.post(`${BASE}/orders/${orderId}/delivered-review/preview`).send(review).expect(200),
  );
}

/** La revue proposée sur son aperçu, au motif commun « Manque non déclaré au départ » par défaut. */
export async function proposeReview(
  agent: Agent,
  orderId: string,
  review: object,
  reasonCode = "shortfall_not_declared",
): Promise<string> {
  const preview = await reviewPreviewOf(agent, orderId, review);
  if (preview.kind !== "possible") {
    throw new Error(`Aperçu refusé : ${preview.code} — ${preview.message}`);
  }
  const response = await agent
    .post(`${BASE}/orders/${orderId}/delivered-review/proposal`)
    .set(INTENT_KEY, freshIntent())
    .send({ ...review, reasonCode, reason: "", seen: preview.seen })
    .expect(201);
  return jsonBody<CreatedIdResponse>(response).id;
}

/** La facture du mois de ces commandes, par la lecture et le calcul mêmes de la facture. */
export async function invoiceOf(ctx: E2eContext, originId: string, orderIds: readonly string[]) {
  const settled = await supplementStateOf(ctx, originId);
  const day = new Date(`${settled.settledOn?.toISOString().slice(0, 10) ?? ""}T00:00:00.000Z`);
  const billable = await ctx.app
    .get(MonthlyInvoicingReader)
    .uninvoicedOrders(new Date(day.getTime() - DAY_MS), new Date(day.getTime() + DAY_MS));
  const orders = billable.filter((order) => orderIds.includes(order.orderId));
  expect(orders).toHaveLength(orderIds.length);
  const { invoice } = simulateInvoiceDossier(orders.map((order) => order.frozen));
  return {
    categories: invoice.vat.categories.map(({ rate, taxableBaseCents, vatCents }) => ({
      rate,
      taxableBaseCents,
      vatCents,
    })),
    totalCents: invoice.totalCents,
  };
}

/** Une revue proposée puis validée par une autre personne : rend le complément créé. */
export async function reviewed(
  ctx: E2eContext,
  orderId: string,
  { author, approver }: Awaited<ReturnType<typeof team>>,
  review: object,
  reasonCode?: string,
): Promise<string> {
  const proposalId = await proposeReview(author.agent, orderId, review, reasonCode);
  const approval = await approve(ctx, approver.agent, proposalId);
  const supplementId = approval.result["supplementOrderId"];
  if (typeof supplementId !== "string") {
    throw new TypeError("La validation n'a pas rendu le complément créé.");
  }
  return supplementId;
}
