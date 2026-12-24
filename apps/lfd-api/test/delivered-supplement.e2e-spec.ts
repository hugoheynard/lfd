/**
 * E2E du **complément constaté après coup** (`documentation/comptabilite/facturation/le-pointage-et-les-rattrapages.md` révisé par le § 36, lot P7).
 *
 * Ce que seul le vrai serveur prouve, par la vraie validation à deux (une
 * personne propose, une autre valide) :
 * - le complément naît remis le jour de l'origine, son bon né remis, son
 *   solde daté de celui de l'origine, sans frais de port ; la facture du mois
 *   porte les deux bons — ses LIGNES, pas seulement son total ;
 * - aucun fait de passation ni de remise, aucun e-mail ;
 * - le comptoir et le taux ne le voient pas ;
 * - une origine engagée refuse, avec la sortie dite, et rien n'est écrit ;
 * - la validation rejouée rend le même complément.
 *
 * Doublée : la signature du jeton (le jeton EST le `sub`).
 */
import {
  addDays,
  type AdminOrdersPage,
  type AdminOrderView,
  type HandoverQueueView,
} from "@lfd/contracts";

import { FlowRateReader } from "../src/lafoliecoffee/accounting/adjustments/domain/ports/flow-rate.reader.js";
import { MonthlyInvoicingReader } from "../src/lafoliecoffee/accounting/domain/ports/monthly-invoicing.reader.js";
import { simulateInvoiceDossier } from "../src/lafoliecoffee/accounting/domain/services/invoice-dossier.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import {
  BASE,
  CROISSANT,
  approve,
  remittedAccountOrder,
  team,
} from "./delivered-correction-scene.js";
import {
  clientNotePdfText,
  proposeSupplement,
  supplementPreviewOf,
  supplementStateOf,
} from "./delivered-supplement-scene.js";
import { bootstrapE2e, E2E_STAFF_SUB, jsonBody, type E2eContext } from "./e2e-harness.js";
import { freshIntent, INTENT_KEY } from "./intent-key.js";

const DAY_MS = 24 * 60 * 60 * 1000;

let ctx: E2eContext;

beforeAll(async () => {
  ctx = await bootstrapE2e({ overrides: [ADMIN_VERIFIER_OVERRIDE] });
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await ctx.reset();
});

/** Le jour d'une colonne `@db.Date`, lu à minuit UTC. */
function dayOf(date: Date | null): string {
  return date?.toISOString().slice(0, 10) ?? "";
}

/** Une origine de 5 croissants, complétée de 2 par la validation à deux. */
async function supplemented() {
  const { author, approver } = await team(ctx);
  const origin = await remittedAccountOrder(ctx, 5);
  const { proposalId, seen } = await proposeSupplement(author.agent, origin.id, [
    { sku: CROISSANT, quantity: 2 },
  ]);
  const approval = await approve(ctx, approver.agent, proposalId);
  const supplementId = approval.result["supplementOrderId"];
  if (typeof supplementId !== "string") {
    throw new TypeError("La validation n'a pas rendu le complément créé.");
  }
  return { author, approver, origin, proposalId, seen, approval, supplementId };
}

describe("un article en plus, par la validation à deux", () => {
  it("🔴 le complément naît remis le jour de l'origine, soldé avec elle, sans port ni fait de passation", async () => {
    const { author, approver, origin, proposalId, seen, approval, supplementId } =
      await supplemented();

    const before = await supplementStateOf(ctx, origin.id);
    const supplement = await supplementStateOf(ctx, supplementId);
    expect(approval).toMatchObject({
      alreadyApproved: false,
      result: { supplementOrderId: supplementId },
    });
    expect(supplement).toMatchObject({
      supply: "after_the_fact",
      status: "fulfilled",
      handedOverAt: before.handedOverAt,
      receivedOn: before.receivedOn,
      settledOn: before.settledOn,
      billedCompanyId: before.billedCompanyId,
      companyId: before.companyId,
      requestedDeliveryDate: before.requestedDeliveryDate,
      placedByStaffId: author.id,
      deliveryOffered: true,
      deliveryFeeCents: 0,
      paymentStatus: "not_required",
      totalCents: seen.totalCents,
      billableTotalCents: seen.totalCents,
    });
    expect(supplement.lines.map((line) => [line.sku, line.quantity])).toEqual([[CROISSANT, 2]]);
    expect(supplement.lines[0]?.unitPriceMillicents).toBe(before.lines[0]?.unitPriceMillicents);
    expect(supplement.deliveryNotes).toEqual([
      expect.objectContaining({ rank: 1, status: "handed_over" }),
    ]);
    expect(await ctx.prisma.orderSupplement.findMany()).toEqual([
      expect.objectContaining({
        orderId: supplementId,
        originOrderId: origin.id,
        kind: "supplement",
        proposalId,
        recordedByStaffId: author.id,
        reasonCode: "surplus_not_declared",
        reason: "Article en plus non saisi — deux de plus dans le sac",
      }),
    ]);
    expect(await ctx.prisma.accountingAdjustment.findMany()).toEqual([
      expect.objectContaining({
        orderId: origin.id,
        gesture: "supplement",
        staffUserId: author.id,
        proposalId,
        approvedByStaffId: approver.id,
      }),
    ]);
    expect(
      await ctx.prisma.activityEvent.count({
        where: { type: "order.supplement_recorded", subjectId: supplementId },
      }),
    ).toBe(1);
    // Ni passation, ni remise annoncées : aucun e-mail, aucun point, aucun transfert.
    expect(
      await ctx.prisma.outboxMessage.count({
        where: {
          type: { in: ["commerce.order_placed", "order.fulfilled"] },
          payload: { path: ["orderId"], equals: supplementId },
        },
      }),
    ).toBe(0);
    expect(
      await ctx.prisma.outboxMessage.count({ where: { key: { contains: supplementId } } }),
    ).toBe(
      await ctx.prisma.outboxMessage.count({
        where: { key: { contains: supplementId }, type: "order.billing_settled" },
      }),
    );
  });

  it("🔴 la facture du mois porte les deux bons, sur le même groupe, sans frais de port", async () => {
    const { origin, supplementId } = await supplemented();
    const settled = await supplementStateOf(ctx, origin.id);
    const day = new Date(`${dayOf(settled.settledOn)}T00:00:00.000Z`);

    const billable = await ctx.app
      .get(MonthlyInvoicingReader)
      .uninvoicedOrders(new Date(day.getTime() - DAY_MS), new Date(day.getTime() + DAY_MS));

    const both = billable.filter((order) => [origin.id, supplementId].includes(order.orderId));
    expect(both).toHaveLength(2);
    expect(new Set(both.map((order) => order.billedCompanyId)).size).toBe(1);
    expect(both.every((order) => order.deliveryNoteNumbers.length === 1)).toBe(true);
    expect(both.map((order) => order.frozen.deliveryFeeCents)).toEqual([0, 0]);
    const dossier = simulateInvoiceDossier(both.map((order) => order.frozen));
    // Les lignes du complément vont à part, « Complément de … » sous elles
    // (`le-pointage-et-les-rattrapages.md`) ; le total, lui, ne bouge pas.
    expect(
      dossier.invoice.lines.map((line) => [
        line.sku,
        line.quantityThousandths,
        line.substitution?.phrase ?? null,
      ]),
    ).toEqual([
      [CROISSANT, 5_000, null],
      [CROISSANT, 2_000, `Complément de ${origin.orderNumber}`],
    ]);
    expect(dossier.invoice.deliveries).toEqual([]);
    expect(dossier.invoice.totalCents).toBe(
      both.reduce((sum, order) => sum + order.frozen.totalCents, 0),
    );
    expect(dossier.differenceCents).toBe(0);
    expect(dossier.inconsistentOrders).toEqual([]);
  });

  it("🔴 le comptoir ne le liste pas, et le taux ne le compte pas", async () => {
    const { origin, supplementId } = await supplemented();
    const state = await supplementStateOf(ctx, origin.id);
    const day = dayOf(state.requestedDeliveryDate);

    const queue = jsonBody<HandoverQueueView>(
      await ctx.asSub(E2E_STAFF_SUB).get(`/admin/handover/file?jour=${day}`).expect(200),
    );
    const listed = JSON.stringify(queue);
    expect(listed).toContain(origin.orderNumber);
    const supplement = await ctx.prisma.order.findUniqueOrThrow({
      where: { id: supplementId },
      select: { orderNumber: true },
    });
    expect(listed).not.toContain(supplement.orderNumber);

    // Le dénominateur du taux, lu par son adaptateur : le complément n'y entre pas.
    const cells = await ctx.app
      .get(FlowRateReader)
      .cellsBetween({ from: day, to: addDays(day, 1) }, []);
    expect(cells.reduce((sum, cell) => sum + cell.served, 0)).toBe(1);
  });

  it("🔴 la validation rejouée rend le même complément, sans en écrire un second", async () => {
    const { approver, proposalId, supplementId } = await supplemented();

    const again = await approve(ctx, approver.agent, proposalId);

    expect(again).toMatchObject({
      alreadyApproved: true,
      result: { supplementOrderId: supplementId },
    });
    expect(await ctx.prisma.orderSupplement.count()).toBe(1);
    expect(await ctx.prisma.order.count({ where: { supply: "after_the_fact" } })).toBe(1);
  });
});

describe("le rattrapage se lit sur la fiche et sur le bon", () => {
  it("🔴 la fiche du complément nomme son origine, son geste, son motif, qui l'a proposé et validé", async () => {
    const { origin, proposalId, supplementId } = await supplemented();
    const settled = await supplementStateOf(ctx, origin.id);
    const link = await ctx.prisma.orderSupplement.findUniqueOrThrow({
      where: { orderId: supplementId },
      select: { recordedAt: true },
    });
    const proposal = await ctx.prisma.accountingAdjustmentProposal.findUniqueOrThrow({
      where: { id: proposalId },
      select: { proposedAt: true, decidedAt: true },
    });

    const view = jsonBody<AdminOrderView>(
      await ctx.asSub(E2E_STAFF_SUB).get(`/admin/orders/${supplementId}`).expect(200),
    );

    expect(view.adjustments).toEqual({
      role: "supplement",
      origin: {
        orderId: origin.id,
        orderNumber: origin.orderNumber,
        receivedOn: dayOf(settled.receivedOn),
      },
      gesture: "supplement",
      recordedAt: link.recordedAt.toISOString(),
      reason: "Article en plus non saisi — deux de plus dans le sac",
      approval: {
        proposedByName: "auteur-livre-corrige Test",
        proposedAt: proposal.proposedAt.toISOString(),
        approvedByName: "validatrice-livre-corrige Test",
        approvedAt: proposal.decidedAt?.toISOString(),
      },
    });
  });

  it("🔴 la fiche de l'origine liste son complément ; une commande sans rattrapage n'en dit rien", async () => {
    const { origin, supplementId } = await supplemented();
    const supplement = await ctx.prisma.order.findUniqueOrThrow({
      where: { id: supplementId },
      select: { orderNumber: true, supplementOf: { select: { recordedAt: true } } },
    });
    const plain = await remittedAccountOrder(ctx, 1);

    const view = jsonBody<AdminOrderView>(
      await ctx.asSub(E2E_STAFF_SUB).get(`/admin/orders/${origin.id}`).expect(200),
    );
    const untouched = jsonBody<AdminOrderView>(
      await ctx.asSub(E2E_STAFF_SUB).get(`/admin/orders/${plain.id}`).expect(200),
    );

    expect(view.adjustments).toEqual({
      role: "origin",
      supplements: [
        {
          orderId: supplementId,
          orderNumber: supplement.orderNumber,
          gesture: "supplement",
          recordedAt: supplement.supplementOf?.recordedAt.toISOString(),
        },
      ],
      corrections: [],
    });
    expect(untouched.adjustments).toBeNull();
  });

  it("🔴 le bon du complément dit, en tête, la commande qu'il complète — jamais le motif", async () => {
    const { origin, supplementId } = await supplemented();
    const supplement = await supplementStateOf(ctx, supplementId);
    const number = supplement.deliveryNotes[0]?.number ?? "";

    const text = await clientNotePdfText(ctx, supplementId, number);
    const frozen = await clientNotePdfText(ctx, supplementId, number, 1);

    for (const printed of [text, frozen]) {
      expect(printed).toContain(`de la commande ${origin.orderNumber}`);
      expect(printed).toContain("ajout");
      expect(printed).not.toContain("deux de plus dans le sac");
    }
  });
});

describe("les refus", () => {
  it("🔴 une origine engagée : l'aperçu nomme l'avoir comme sortie, et rien n'est écrit", async () => {
    const { author } = await team(ctx);
    const origin = await remittedAccountOrder(ctx, 5);
    await ctx.prisma.orderCollection.update({
      where: { orderId: origin.id },
      data: {
        state: "settled_otherwise",
        settledNote: "réglé par virement",
        settledByStaffId: author.id,
      },
    });

    const preview = await supplementPreviewOf(author.agent, origin.id, [
      { sku: CROISSANT, quantity: 2 },
    ]);

    expect(preview).toMatchObject({ kind: "refused", code: "orders.supplement.engaged" });
    expect(preview.kind === "refused" ? preview.message : "").toContain(
      "l'avoir de l'équipe n'existe pas encore : voyez avec la comptabilité",
    );
    const refused = await author.agent
      .post(`${BASE}/orders/${origin.id}/supplement/proposal`)
      .set(INTENT_KEY, freshIntent())
      .send({
        lines: [{ sku: CROISSANT, quantity: 2 }],
        reasonCode: "surplus_not_declared",
        reason: "",
        seen: { totalHtCents: 1, totalCents: 1, unitPrices: [] },
      });
    expect(refused.status).toBe(409);
    expect(await ctx.prisma.order.count({ where: { supply: "after_the_fact" } })).toBe(0);
    expect(await ctx.prisma.accountingAdjustmentProposal.count()).toBe(0);
  });

  it("un complément ne se complète pas : complétez la commande d'origine", async () => {
    const { author, supplementId } = await supplemented();

    const preview = await supplementPreviewOf(author.agent, supplementId, [
      { sku: CROISSANT, quantity: 1 },
    ]);

    expect(preview).toMatchObject({ kind: "refused", code: "orders.supplement.is_supplement" });
  });

  it("un article dit deux fois, ou une quantité nulle, est un 400 avant tout calcul", async () => {
    const { author } = await team(ctx);
    const origin = await remittedAccountOrder(ctx, 5);

    for (const lines of [
      [
        { sku: CROISSANT, quantity: 1 },
        { sku: CROISSANT, quantity: 1 },
      ],
      [{ sku: CROISSANT, quantity: 0 }],
    ]) {
      await author.agent
        .post(`${BASE}/orders/${origin.id}/supplement/preview`)
        .send({ lines })
        .expect(400);
    }
  });
});

describe("la liste des commandes", () => {
  it("nomme le rattrapage et la commande qu'il complète ; l'origine reste ordinaire", async () => {
    const { origin, supplementId } = await supplemented();
    const { orderNumber } = await ctx.prisma.order.findUniqueOrThrow({ where: { id: origin.id } });

    const page = jsonBody<AdminOrdersPage>(
      await ctx.asSub(E2E_STAFF_SUB).get("/admin/orders").expect(200),
    );

    const catchUps = new Map(page.rows.map((row) => [row.id, row.catchUp ?? null]));
    expect(catchUps.get(supplementId)).toEqual({
      kind: "supplement",
      originOrderNumber: orderNumber,
    });
    expect(catchUps.get(origin.id)).toBeNull();
  });
});
