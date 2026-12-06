/**
 * E2E de la **validation à deux** — l'annulation constatée, proposée puis
 * validée (`documentation/comptabilite/facturation/le-pointage-et-les-rattrapages.md`, lot V2).
 *
 * Ce que seul le vrai serveur prouve, par le vrai port de l'annulation
 * (`ObservedOrderClosure`) et de vraies commandes :
 * - proposer n'annule rien ; valider par une autre personne annule au nom de
 *   l'auteur, et la trace porte la proposition et le validateur ;
 * - l'auteur sans son droit propre est refusé ; avec, la trace le marque ;
 * - deux validateurs concurrents : une annulation, une trace, une validée ;
 * - une seule proposition vivante par commande (l'index partiel) ;
 * - la liste nomme le payeur (lecture du commerce), le motif, et l'atelier
 *   et la marchandise vus par l'aperçu, figés dans le `payload` ;
 * - refuser sans note est refusé ; refuser et retirer ne touchent pas la commande ;
 * - le taux : en souffrance tant qu'elle attend, rattrapée une fois validée,
 *   et toujours au dénominateur, annulée ;
 * - les droits (403).
 *
 * Doublée : la signature du jeton (le jeton EST le `sub`).
 */
import {
  addDays,
  instantToLocal,
  type AdjustmentProposalApprovalView,
  type AdjustmentProposalsView,
  type CreatedIdResponse,
  type ObservedCancellationPreviewView,
} from "@lfd/contracts";
import { type FlowRateView, type UnconfirmedDeliveriesView } from "@lfd/backoffice-contracts";

import {
  CompanyStatus,
  CustomerRole,
  DeferredTerm,
  OrderStatus,
} from "../src/platform/database/client/client.js";
import { staffWithRole } from "./delivery-driver-scene.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import {
  bootstrapE2e,
  daysAgo,
  E2E_STAFF_ID,
  E2E_STAFF_SUB,
  jsonBody,
  placedDaysAgo,
  type E2eContext,
} from "./e2e-harness.js";
import { attachTo, createCompany, createUser } from "./factories.js";
import { freshIntent, INTENT_KEY } from "./intent-key.js";
import { pickupSite, placeOrder, type PlacedTestOrder } from "./order-factory.js";

const BASE = "/admin/accounting/adjustments";

let ctx: E2eContext;
let sequence = 0;

beforeAll(async () => {
  ctx = await bootstrapE2e({ overrides: [ADMIN_VERIFIER_OVERRIDE] });
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await ctx.reset();
  await ctx.prisma.accountingAdjustmentMeasure.create({
    data: { id: "measure", measuredFrom: new Date(daysAgo(30)) },
  });
});

type Agent = ReturnType<E2eContext["asSub"]>;

const admin = (): Agent => ctx.asSub(E2E_STAFF_SUB);

const today = (): string => instantToLocal(new Date()).day;

/** Les rôles de la scène : qui propose (et valide les autres), qui valide seulement. */
async function team(): Promise<{
  readonly author: { readonly id: string; readonly agent: Agent };
  readonly approver: { readonly id: string; readonly agent: Agent };
  readonly second: { readonly id: string; readonly agent: Agent };
}> {
  for (const role of [
    {
      key: "rattrapeur",
      label: "Rattrapeur",
      grants: [
        { resource: "b2b_accounting_adjustments", action: "write" },
        { resource: "b2b_accounting_adjustments_approval", action: "write" },
      ],
    },
    {
      key: "validatrice",
      label: "Validatrice",
      grants: [
        { resource: "b2b_accounting_adjustments", action: "read" },
        { resource: "b2b_accounting_adjustments_approval", action: "write" },
      ],
    },
  ]) {
    await admin().post("/admin/staff-roles").send(role).expect(201);
  }
  return {
    author: await staffWithRole(ctx, "auteur-rattrapage", "rattrapeur"),
    approver: await staffWithRole(ctx, "validatrice-rattrapage", "validatrice"),
    second: await staffWithRole(ctx, "seconde-validatrice", "validatrice"),
  };
}

/** Une commande au compte à retirer, passée il y a trois jours pour hier, jamais retirée. */
async function absentPickup(raisonSociale = "Café de Test SAS"): Promise<PlacedTestOrder> {
  sequence += 1;
  const company = await createCompany(ctx.prisma, { status: CompanyStatus.active, raisonSociale });
  await ctx.prisma.company.update({
    where: { id: company.id },
    data: { grantedTerms: [DeferredTerm.monthly] },
  });
  const buyer = await createUser(ctx.prisma, { auth0Sub: `auth0|proposition-${String(sequence)}` });
  await attachTo(ctx.prisma, buyer.id, company.id, CustomerRole.owner);
  return placeOrder(ctx, {
    buyerUserId: buyer.id,
    companyId: company.id,
    settlement: "account",
    fulfillment: { method: "pickup", pickupSiteId: await pickupSite(ctx.prisma) },
    placedAt: new Date(placedDaysAgo(3)),
    forDay: addDays(today(), -1),
  });
}

async function previewOf(agent: Agent, orderId: string): Promise<ObservedCancellationPreviewView> {
  return jsonBody<ObservedCancellationPreviewView>(
    await agent
      .get(`${BASE}/orders/${orderId}/observed-cancellation/preview`)
      .query({ cause: "customer_absent" })
      .expect(200),
  );
}

/** L'aperçu, puis la proposition avec le `seen` qu'il a montré. */
async function propose(agent: Agent, orderId: string): Promise<string> {
  const preview = await previewOf(agent, orderId);
  if (preview.kind !== "closable") {
    throw new Error(`Aperçu refusé : ${preview.code} — ${preview.message}`);
  }
  const response = await agent
    .post(`${BASE}/orders/${orderId}/observed-cancellation/proposal`)
    .set(INTENT_KEY, freshIntent())
    .send({ cause: "customer_absent", reason: "personne au comptoir", seen: preview.seen })
    .expect(201);
  return jsonBody<CreatedIdResponse>(response).id;
}

function approve(agent: Agent, proposalId: string) {
  return agent.post(`${BASE}/proposals/${proposalId}/approval`).set(INTENT_KEY, freshIntent());
}

const orderOf = (orderId: string) =>
  ctx.prisma.order.findUniqueOrThrow({
    where: { id: orderId },
    select: { status: true, cancelledBy: true, cancellationObservedCause: true },
  });

const proposalOf = (proposalId: string) =>
  ctx.prisma.accountingAdjustmentProposal.findUniqueOrThrow({ where: { id: proposalId } });

async function flowRate(): Promise<FlowRateView> {
  return jsonBody<FlowRateView>(
    await admin()
      .get(`${BASE}/flow-rate`)
      .query({ from: addDays(today(), -7), to: addDays(today(), 1) })
      .expect(200),
  );
}

describe("proposer, puis valider par une autre personne", () => {
  it("🔴 proposer n'annule rien ; valider annule au nom de l'auteur, et la trace nomme la proposition et le validateur", async () => {
    const { author, approver } = await team();
    const order = await absentPickup();

    const proposalId = await propose(author.agent, order.id);
    await ctx.drain();

    expect((await orderOf(order.id)).status).not.toBe(OrderStatus.cancelled);
    expect(await proposalOf(proposalId)).toMatchObject({
      status: "pending",
      orderReference: order.orderNumber,
      proposedByStaffId: author.id,
      reasonCode: "customer_absent",
    });
    expect(await flowRate()).toMatchObject({ served: 1, adjusted: 0, suffering: 1 });

    const approved = jsonBody<AdjustmentProposalApprovalView>(
      await approve(approver.agent, proposalId).expect(200),
    );
    await ctx.drain();

    expect(approved).toMatchObject({ alreadyApproved: false, result: {} });
    expect(await orderOf(order.id)).toEqual({
      status: OrderStatus.cancelled,
      cancelledBy: author.id,
      cancellationObservedCause: "customer_absent",
    });
    expect(await ctx.prisma.accountingAdjustment.findMany()).toEqual([
      expect.objectContaining({
        id: approved.adjustmentId,
        orderId: order.id,
        gesture: "observed_cancellation",
        reasonCode: "customer_absent",
        reason: "Client absent — personne au comptoir",
        staffUserId: author.id,
        proposalId,
        approvedByStaffId: approver.id,
        selfApproved: false,
      }),
    ]);
    expect(await proposalOf(proposalId)).toMatchObject({
      status: "approved",
      adjustmentId: approved.adjustmentId,
      result: {},
      decidedByStaffId: approver.id,
      executingByStaffId: null,
    });
    const facts = await ctx.prisma.activityEvent.findMany({
      where: { type: { startsWith: "accounting_adjustment_proposal." } },
      orderBy: { occurredAt: "asc" },
      select: { type: true },
    });
    expect(facts.map((fact) => fact.type)).toEqual([
      "accounting_adjustment_proposal.proposed",
      "accounting_adjustment_proposal.approved",
    ]);
    // Annulée, elle reste au dénominateur : le rattrapage la garde (§ 30 S4).
    expect(await flowRate()).toMatchObject({ served: 1, adjusted: 1, suffering: 0 });
  });

  it("la liste dit « À valider » et « Mes propositions » : le payeur, le motif, l'atelier vu à la proposition", async () => {
    const { author, approver } = await team();
    const order = await absentPickup("Boulangerie du Port SARL");
    const seenByAuthor = await previewOf(author.agent, order.id);
    if (seenByAuthor.kind !== "closable") {
      throw new Error("aperçu refusé");
    }
    const proposalId = await propose(author.agent, order.id);

    const pending = jsonBody<AdjustmentProposalsView>(
      await approver.agent.get(`${BASE}/proposals`).query({ status: "pending" }).expect(200),
    );
    const mine = jsonBody<AdjustmentProposalsView>(
      await approver.agent.get(`${BASE}/proposals`).query({ mine: "true" }).expect(200),
    );

    expect(pending).toMatchObject({ total: 1, page: 1 });
    expect(pending.proposals[0]).toMatchObject({
      id: proposalId,
      orderReference: order.orderNumber,
      mine: false,
      act: {
        gesture: "observed_cancellation",
        cause: "customer_absent",
        notifyCustomer: false,
        workshopStage: seenByAuthor.workshopStage,
        goods: seenByAuthor.goods,
      },
      reasonCode: "customer_absent",
      reasonLabel: "Client absent",
      reason: "personne au comptoir",
      payerName: "Boulangerie du Port SARL",
    });
    // Figés dans le `payload` à la proposition, sans migration.
    expect((await proposalOf(proposalId)).payload).toMatchObject({
      workshopStage: seenByAuthor.workshopStage,
      goods: seenByAuthor.goods,
    });
    expect(mine.total).toBe(0);
  });
});

describe("le droit de valider", () => {
  it("l'auteur sans son droit propre est refusé ; avec, la trace marque la validation par l'auteur", async () => {
    const { author } = await team();
    const refused = await absentPickup();
    const refusedId = await propose(author.agent, refused.id);

    await approve(author.agent, refusedId).expect(403);
    expect((await proposalOf(refusedId)).status).toBe("pending");

    // L'administrateur des e2e tient les deux droits.
    const order = await absentPickup();
    const proposalId = await propose(admin(), order.id);
    await approve(admin(), proposalId).expect(200);

    expect(await ctx.prisma.accountingAdjustment.findFirstOrThrow()).toMatchObject({
      staffUserId: E2E_STAFF_ID,
      approvedByStaffId: E2E_STAFF_ID,
      selfApproved: true,
    });
  });

  it("valider et refuser demandent le droit de validation", async () => {
    await admin()
      .post("/admin/staff-roles")
      .send({
        key: "rattrapages-sans-validation",
        label: "Rattrapages sans validation",
        grants: [{ resource: "b2b_accounting_adjustments", action: "write" }],
      })
      .expect(201);
    const writer = await staffWithRole(
      ctx,
      "rattrapeur-sans-validation",
      "rattrapages-sans-validation",
    );
    const order = await absentPickup();
    const proposalId = await propose(admin(), order.id);

    await approve(writer.agent, proposalId).expect(403);
    await writer.agent
      .post(`${BASE}/proposals/${proposalId}/rejection`)
      .set(INTENT_KEY, freshIntent())
      .send({ note: "non" })
      .expect(403);
  });
});

describe("deux validateurs, une proposition vivante", () => {
  it("🔴 deux validateurs concurrents : une seule annulation, une seule trace, une proposition validée", async () => {
    const { author, approver, second } = await team();
    const order = await absentPickup();
    const proposalId = await propose(author.agent, order.id);

    const [first, other] = await Promise.all([
      approve(approver.agent, proposalId),
      approve(second.agent, proposalId),
    ]);
    await ctx.drain();

    expect([first.status, other.status]).toContain(200);
    expect(await ctx.prisma.accountingAdjustment.count()).toBe(1);
    expect(await ctx.prisma.activityEvent.count({ where: { type: "order.cancelled" } })).toBe(1);
    expect((await proposalOf(proposalId)).status).toBe("approved");
  });

  it("une seule proposition vivante par commande", async () => {
    const { author } = await team();
    const order = await absentPickup();
    await propose(author.agent, order.id);
    const preview = await previewOf(author.agent, order.id);
    if (preview.kind !== "closable") {
      throw new Error("aperçu refusé");
    }

    const response = await author.agent
      .post(`${BASE}/orders/${order.id}/observed-cancellation/proposal`)
      .set(INTENT_KEY, freshIntent())
      .send({ cause: "customer_absent", seen: preview.seen })
      .expect(409);

    expect(response.text).toContain("Une proposition attend déjà sur cette commande");
    expect(await ctx.prisma.accountingAdjustmentProposal.count()).toBe(1);
  });

  it("« Autre » sans précision est refusée ; avec, proposée puis validée, la cause est écrite", async () => {
    const { author, approver } = await team();
    const order = await absentPickup();
    const preview = jsonBody<ObservedCancellationPreviewView>(
      await author.agent
        .get(`${BASE}/orders/${order.id}/observed-cancellation/preview`)
        .query({ cause: "other" })
        .expect(200),
    );
    if (preview.kind !== "closable") {
      throw new Error("aperçu refusé");
    }
    const proposeOther = (reason: string) =>
      author.agent
        .post(`${BASE}/orders/${order.id}/observed-cancellation/proposal`)
        .set(INTENT_KEY, freshIntent())
        .send({ cause: "other", reason, seen: preview.seen });

    await proposeOther("  ").expect(400);
    expect(await ctx.prisma.accountingAdjustmentProposal.count()).toBe(0);

    const proposalId = jsonBody<CreatedIdResponse>(
      await proposeOther("chantier fermé").expect(201),
    ).id;
    const unconfirmed = jsonBody<UnconfirmedDeliveriesView>(
      await admin().get("/admin/accounting/unconfirmed-deliveries").expect(200),
    );
    expect(
      unconfirmed.orders.find((one) => one.orderId === order.id)?.proposalPendingSince,
    ).not.toBeNull();

    await approve(approver.agent, proposalId).expect(200);
    await ctx.drain();

    expect(await orderOf(order.id)).toMatchObject({ cancellationObservedCause: "other" });
  });

  it("un `seen` qui n'est plus celui de l'aperçu ne propose rien", async () => {
    const { author } = await team();
    const order = await absentPickup();
    const preview = await previewOf(author.agent, order.id);
    if (preview.kind !== "closable") {
      throw new Error("aperçu refusé");
    }

    await author.agent
      .post(`${BASE}/orders/${order.id}/observed-cancellation/proposal`)
      .set(INTENT_KEY, freshIntent())
      .send({
        cause: "customer_absent",
        seen: { ...preview.seen, totalCents: preview.seen.totalCents + 1 },
      })
      .expect(409);

    expect(await ctx.prisma.accountingAdjustmentProposal.count()).toBe(0);
  });
});

describe("refuser, retirer", () => {
  it("refuser sans note est refusé ; avec, la proposition est close et la commande intacte", async () => {
    const { author, approver } = await team();
    const order = await absentPickup();
    const proposalId = await propose(author.agent, order.id);
    const reject = (note: string) =>
      approver.agent
        .post(`${BASE}/proposals/${proposalId}/rejection`)
        .set(INTENT_KEY, freshIntent())
        .send({ note });

    await reject("   ").expect(400);
    await reject("le client est passé à 18 h").expect(204);

    expect(await proposalOf(proposalId)).toMatchObject({
      status: "rejected",
      decisionNote: "le client est passé à 18 h",
      decidedByStaffId: approver.id,
    });
    expect((await orderOf(order.id)).status).not.toBe(OrderStatus.cancelled);
    expect(await flowRate()).toMatchObject({ suffering: 1, adjusted: 0 });
  });

  it("seul l'auteur retire", async () => {
    const { author, approver } = await team();
    const order = await absentPickup();
    const proposalId = await propose(author.agent, order.id);
    const withdraw = (agent: Agent) =>
      agent.post(`${BASE}/proposals/${proposalId}/withdrawal`).set(INTENT_KEY, freshIntent());

    await withdraw(approver.agent).expect(403);
    await withdraw(author.agent).expect(204);

    expect((await proposalOf(proposalId)).status).toBe("withdrawn");
    await approve(approver.agent, proposalId).expect(409);
  });
});
