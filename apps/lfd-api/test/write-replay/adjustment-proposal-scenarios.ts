import type { CreatedIdResponse, ObservedCancellationPreviewView } from "@lfd/contracts";

import {
  CompanyStatus,
  CustomerRole,
  DeferredTerm,
} from "../../src/platform/database/client/client.js";
import { staffWithRole } from "../delivery-driver-scene.js";
import { jsonBody, type E2eContext } from "../e2e-harness.js";
import { attachTo, createCompany, createUser } from "../factories.js";
import { freshIntent, INTENT_KEY } from "../intent-key.js";
import { pickupSite, placeOrder } from "../order-factory.js";
import { routeKey, STAFF, type ScenarioSet } from "./scenario.js";

const CONTROLLER =
  "lafoliecoffee/accounting/adjustments/http/admin-adjustment-proposals.controller.ts";
const BASE = "/admin/accounting/adjustments";
/** Un autre auteur que l'appelant du rejeu : on ne refuse pas sa propre proposition. */
const OTHER_AUTHOR = "auteur-rejeu-proposition";

/** Une commande au compte à retirer, jamais retirée : constatable. */
async function placedOrder(ctx: E2eContext, sub: string): Promise<string> {
  const company = await createCompany(ctx.prisma, { status: CompanyStatus.active });
  await ctx.prisma.company.update({
    where: { id: company.id },
    data: { grantedTerms: [DeferredTerm.monthly] },
  });
  const buyer = await createUser(ctx.prisma, { auth0Sub: sub });
  await attachTo(ctx.prisma, buyer.id, company.id, CustomerRole.owner);
  const order = await placeOrder(ctx, {
    buyerUserId: buyer.id,
    companyId: company.id,
    settlement: "account",
    fulfillment: { method: "pickup", pickupSiteId: await pickupSite(ctx.prisma) },
  });
  return order.id;
}

/** Le corps de la proposition, avec le `seen` de l'aperçu. */
async function proposalBody(ctx: E2eContext, orderId: string): Promise<object> {
  const preview = jsonBody<ObservedCancellationPreviewView>(
    await ctx
      .asSub(STAFF)
      .get(`${BASE}/orders/${orderId}/observed-cancellation/preview`)
      .query({ cause: "customer_absent" })
      .expect(200),
  );
  if (preview.kind !== "closable") {
    throw new RangeError(`L'aperçu du rejeu refuse : ${preview.message}`);
  }
  return { cause: "customer_absent", reason: "rejeu", seen: preview.seen };
}

/** Une proposition en attente, faite par `sub` (qui doit pouvoir proposer). */
async function pendingProposal(ctx: E2eContext, sub: string, buyerSub: string): Promise<string> {
  const orderId = await placedOrder(ctx, buyerSub);
  const response = await ctx
    .asSub(sub)
    .post(`${BASE}/orders/${orderId}/observed-cancellation/proposal`)
    .set(INTENT_KEY, freshIntent())
    .send(await proposalBody(ctx, orderId))
    .expect(201);
  return jsonBody<CreatedIdResponse>(response).id;
}

/** Un second membre de l'équipe, qui rattrape. */
async function otherAuthor(ctx: E2eContext): Promise<void> {
  await ctx
    .asSub(STAFF)
    .post("/admin/staff-roles")
    .send({
      key: "rattrapeur-rejeu",
      label: "Rattrapeur du rejeu",
      grants: [{ resource: "b2b_accounting_adjustments", action: "write" }],
    })
    .expect(201);
  await staffWithRole(ctx, OTHER_AUTHOR, "rattrapeur-rejeu");
}

/** La validation à deux (`plan-pointage-avant-facture.md`, § 29) : proposer, valider, refuser, retirer. */
export const ADJUSTMENT_PROPOSAL_SCENARIOS: ScenarioSet = {
  // Proposer : le rejeu ne réécrit pas la proposition, ne rejournalise rien.
  [routeKey(CONTROLLER, "propose")]: async ({ ctx }) => {
    const orderId = await placedOrder(ctx, "auth0|proposition-rejeu");
    return {
      sub: STAFF,
      path: `${BASE}/orders/${orderId}/observed-cancellation/proposal`,
      body: await proposalBody(ctx, orderId),
    };
  },

  // Valider (l'administrateur du rejeu tient le droit de valider la sienne) :
  // le rejeu ne réannule rien, ne retrace rien, ne resonne pas.
  [routeKey(CONTROLLER, "approve")]: async ({ ctx }) => {
    const proposalId = await pendingProposal(ctx, STAFF, "auth0|validation-rejeu");
    return { sub: STAFF, path: `${BASE}/proposals/${proposalId}/approval` };
  },

  // Refuser la proposition d'un autre : le rejeu ne réécrit pas le refus.
  [routeKey(CONTROLLER, "reject")]: async ({ ctx }) => {
    await otherAuthor(ctx);
    const proposalId = await pendingProposal(ctx, OTHER_AUTHOR, "auth0|refus-rejeu");
    return {
      sub: STAFF,
      path: `${BASE}/proposals/${proposalId}/rejection`,
      body: { note: "le client est venu" },
    };
  },

  // Retirer la sienne : le rejeu ne réécrit pas le retrait.
  [routeKey(CONTROLLER, "withdraw")]: async ({ ctx }) => {
    const proposalId = await pendingProposal(ctx, STAFF, "auth0|retrait-rejeu");
    return { sub: STAFF, path: `${BASE}/proposals/${proposalId}/withdrawal` };
  },
};
