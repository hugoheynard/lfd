/**
 * **La scène du livré corrigé** (`le-pointage-et-les-rattrapages.md` et
 * 34) — une commande au compte, passée par le vrai chemin, remise par la
 * commande du commerce (le BL naît remis, le solde se pose), puis corrigée
 * par la vraie validation à deux : une personne propose, une autre valide.
 *
 * ⚠️ La ligne d'encaissement et l'engagement se posent par Prisma, comme dans
 * `billable-amounts.e2e-spec.ts` : aucune route ne les écrit sans un lot ou
 * une facture.
 */
import {
  type AdjustmentProposalApprovalView,
  type CreatedIdResponse,
  type DeliveredCorrectionPreviewView,
  type DeliveredCorrectionSeenView,
} from "@lfd/contracts";

import {
  CompanyStatus,
  CustomerRole,
  DeferredTerm,
} from "../src/platform/database/client/client.js";
import { staffWithRole } from "./delivery-driver-scene.js";
import { daysAgo, E2E_STAFF_SUB, jsonBody, type E2eContext } from "./e2e-harness.js";
import { attachTo, createCompany, createUser } from "./factories.js";
import { freshIntent, INTENT_KEY } from "./intent-key.js";
import { handOver, type OrderLineSeed, type PlacedTestOrder } from "./order-factory.js";
import { placeServedOrder } from "./served-order.js";

export const BASE = "/admin/accounting/adjustments";
/** Le croissant du semis, au tarif du catalogue. */
export const CROISSANT = "VIE-001-1";

type Agent = ReturnType<E2eContext["asSub"]>;

export interface Member {
  readonly id: string;
  readonly agent: Agent;
}

let sequence = 0;

/** Qui propose (et peut valider les autres), et qui valide seulement. */
export async function team(ctx: E2eContext): Promise<{
  readonly author: Member;
  readonly approver: Member;
}> {
  for (const role of [
    {
      key: "rattrapeur-livre",
      label: "Rattrapeur du livré",
      grants: [
        { resource: "b2b_accounting_adjustments", action: "write" },
        { resource: "b2b_accounting_adjustments_approval", action: "write" },
      ],
    },
    {
      key: "validatrice-livre",
      label: "Validatrice du livré",
      grants: [
        { resource: "b2b_accounting_adjustments", action: "read" },
        { resource: "b2b_accounting_adjustments_approval", action: "write" },
      ],
    },
  ]) {
    await ctx.asSub(E2E_STAFF_SUB).post("/admin/staff-roles").send(role).expect(201);
  }
  return {
    author: await staffWithRole(ctx, "auteur-livre-corrige", "rattrapeur-livre"),
    approver: await staffWithRole(ctx, "validatrice-livre-corrige", "validatrice-livre"),
  };
}

/**
 * Une commande au compte de `quantity` croissants (et des `others` articles,
 * s'il y en a), servie hier, passée trois jours avant, sa ligne
 * d'encaissement ouverte, puis remise maintenant.
 */
export async function remittedAccountOrder(
  ctx: E2eContext,
  quantity: number,
  others: readonly OrderLineSeed[] = [],
  optionChoices: OrderLineSeed["optionChoices"] = undefined,
): Promise<PlacedTestOrder> {
  sequence += 1;
  const company = await createCompany(ctx.prisma, { status: CompanyStatus.active });
  await ctx.prisma.company.update({
    where: { id: company.id },
    data: { grantedTerms: [DeferredTerm.monthly] },
  });
  const buyer = await createUser(ctx.prisma, { auth0Sub: `auth0|livre-${String(sequence)}` });
  await attachTo(ctx.prisma, buyer.id, company.id, CustomerRole.owner);
  // Par le vrai chemin, trois jours avant hier, l'horloge fixe d'une suite comprise.
  const order = await placeServedOrder(ctx, {
    buyerUserId: buyer.id,
    companyId: company.id,
    servedAt: new Date(daysAgo(1)),
    lines: [
      { sku: CROISSANT, quantity, ...(optionChoices === undefined ? {} : { optionChoices }) },
      ...others,
    ],
  });
  const placed = await ctx.prisma.order.findUniqueOrThrow({ where: { id: order.id } });
  await ctx.prisma.orderCollection.create({
    data: {
      orderId: order.id,
      state: "due",
      amountCents: placed.totalCents,
      updatedAt: new Date(),
    },
  });
  await handOver(ctx, order);
  return order;
}

/** L'aperçu du livré corrigé, tel que l'écran l'appelle. */
export async function previewOf(
  agent: Agent,
  orderId: string,
  delivered: number,
): Promise<DeliveredCorrectionPreviewView> {
  return jsonBody<DeliveredCorrectionPreviewView>(
    await agent
      .post(`${BASE}/orders/${orderId}/delivered-correction/preview`)
      .send({ departing: [{ sku: CROISSANT, quantity: delivered }] })
      .expect(200),
  );
}

/** L'aperçu, puis la proposition avec le `seen` qu'il a montré. */
export async function propose(
  agent: Agent,
  orderId: string,
  delivered: number,
): Promise<{ readonly proposalId: string; readonly seen: DeliveredCorrectionSeenView }> {
  const preview = await previewOf(agent, orderId, delivered);
  if (preview.kind !== "correctable") {
    throw new Error(`Aperçu refusé : ${preview.code} — ${preview.message}`);
  }
  const response = await agent
    .post(`${BASE}/orders/${orderId}/delivered-correction/proposal`)
    .set(INTENT_KEY, freshIntent())
    .send({
      departing: [{ sku: CROISSANT, quantity: delivered }],
      reasonCode: "shortfall_not_declared",
      reason: "deux écrasés au fond du sac",
      seen: preview.seen,
    })
    .expect(201);
  return { proposalId: jsonBody<CreatedIdResponse>(response).id, seen: preview.seen };
}

/** Valider, par une autre personne que l'auteur. */
export async function approve(
  ctx: E2eContext,
  agent: Agent,
  proposalId: string,
): Promise<AdjustmentProposalApprovalView> {
  const approval = jsonBody<AdjustmentProposalApprovalView>(
    await agent
      .post(`${BASE}/proposals/${proposalId}/approval`)
      .set(INTENT_KEY, freshIntent())
      .expect(200),
  );
  await ctx.drain();
  return approval;
}

/** Le bon de livraison du rang 1, avec ses lignes, ses parts et ses versions. */
export function noteOf(ctx: E2eContext, orderId: string) {
  return ctx.prisma.deliveryNote.findFirstOrThrow({
    where: { orderId, rank: 1 },
    include: {
      lines: { orderBy: { id: "asc" } },
      discounts: true,
      versions: { orderBy: { contentVersion: "asc" } },
    },
  });
}

/** Le solde et la ligne d'encaissement de la commande. */
export async function moneyOf(
  ctx: E2eContext,
  orderId: string,
): Promise<{ readonly billable: number | null; readonly collection: number | null }> {
  const order = await ctx.prisma.order.findUniqueOrThrow({
    where: { id: orderId },
    select: { billableTotalCents: true },
  });
  const collection = await ctx.prisma.orderCollection.findUnique({ where: { orderId } });
  return { billable: order.billableTotalCents, collection: collection?.amountCents ?? null };
}
