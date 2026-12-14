/**
 * E2E — **la validation à quatre yeux, en réglage**
 * (`documentation/comptabilite/facturation/le-pointage-et-les-rattrapages.md`).
 *
 * Ce que seul le vrai serveur prouve :
 * - le réglage se lit allumé sans ligne, et ne s'éteint pas tant que le
 *   pointage ne retient pas la facture ; le pointage ne s'éteint pas tant que
 *   lui est éteint (409, dans les deux ordres) ; le geste est journalisé ;
 * - éteint, une personne qui n'a QUE le droit du geste applique sa correction
 *   du livré : la réponse le dit, le bon change, la trace garde le motif, le
 *   pointage du bon tombe ; puis l'auteur pointe son bon.
 *
 * Doublée : la signature du jeton (le jeton EST le `sub`). Aucune date
 * absolue : le mois est le précédent du jour du test, l'horloge celle de la scène.
 */
import {
  type AdjustmentProposalOutcomeView,
  type DeliveredCorrectionPreviewView,
} from "@lfd/contracts";
import {
  type AdjustmentFourEyesView,
  type MonthlyInvoiceReportView,
} from "@lfd/backoffice-contracts";

import {
  closesAt,
  ctx,
  DAY_MS,
  invoicedPayer,
  month,
  setUpEntity,
  staff,
  useCollectionReturnScene,
} from "./collection-returns-scene.js";
import { staffWithRole } from "./delivery-driver-scene.js";
import { jsonBody } from "./e2e-harness.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";
import { handOver } from "./order-factory.js";
import { placeServedOrder } from "./served-order.js";

useCollectionReturnScene();

const FOUR_EYES = "/admin/accounting/settings/four-eyes";
const HOLD = "/admin/accounting/settings/pointage";
const BASE = "/admin/accounting/adjustments";
/** Le SKU que `placeServedOrder` commande. */
const CROISSANT = "VIE-001-1";
const MONTHLY = "/admin/accounting/monthly-invoices";
const BOTH_OFF = "Allumez d'abord le pointage.";

/** L'émission des factures de la clôture de l'entité. */
async function issue(entityId: string): Promise<MonthlyInvoiceReportView> {
  const response = await staff()
    .post(MONTHLY)
    .send({ legalEntityId: entityId, periodClosesAt: closesAt.toISOString() })
    .expect(200);
  return jsonBody<MonthlyInvoiceReportView>(response);
}

/** Le blocage par le pointage, allumé au début du mois. */
async function holdSinceMonthStart(): Promise<void> {
  const startsAt = month.cycle().startsAt;
  await ctx.prisma.orderPointageHold.create({
    data: { id: "pointage", holds: true, enabledFrom: startsAt, updatedAt: startsAt },
  });
}

/** Qui corrige sans pouvoir valider : le seul droit du geste. */
async function corrector() {
  await staff()
    .post("/admin/staff-roles")
    .send({
      key: "correcteur-seul",
      label: "Correcteur sans validation",
      grants: [{ resource: "b2b_accounting_adjustments", action: "write" }],
    })
    .expect(201);
  return staffWithRole(ctx, "correcteur-quatre-yeux", "correcteur-seul");
}

describe("le réglage « Validation à quatre yeux »", () => {
  it("🔴 se lit allumé sans ligne ; les deux réglages ne s'éteignent pas ensemble, dans les deux ordres", async () => {
    expect(jsonBody<AdjustmentFourEyesView>(await staff().get(FOUR_EYES).expect(200))).toEqual({
      enabled: true,
    });
    // Le pointage ne retient rien (ligne absente) : éteindre est refusé.
    const refused = await staff().put(FOUR_EYES).send({ enabled: false }).expect(409);
    expect(JSON.stringify(refused.body)).toContain(BOTH_OFF);

    await holdSinceMonthStart();
    await staff().put(FOUR_EYES).send({ enabled: false }).expect(204);
    // Rejoué : le même état ne s'écrit ni ne se trace.
    await staff().put(FOUR_EYES).send({ enabled: false }).expect(204);
    expect(jsonBody<AdjustmentFourEyesView>(await staff().get(FOUR_EYES).expect(200))).toEqual({
      enabled: false,
    });
    // L'autre ordre : le pointage ne s'éteint plus.
    await staff().put(HOLD).send({ holds: false }).expect(409);

    await staff().put(FOUR_EYES).send({ enabled: true }).expect(204);
    await staff().put(HOLD).send({ holds: false }).expect(204);
    expect(
      await ctx.prisma.activityEvent.count({
        where: { type: "accounting_settings.four_eyes_set" },
      }),
    ).toBe(2);
  });
});

describe("validation à quatre yeux éteinte : le geste s'applique", () => {
  it("🔴 sans droit de validation, la correction s'applique, le pointage tombe ; l'auteur repointe", async () => {
    const entityId = await setUpEntity(staff);
    const payerId = await invoicedPayer(ctx, staff, entityId, closesAt);
    await holdSinceMonthStart();
    await staff().put(FOUR_EYES).send({ enabled: false }).expect(204);
    const owner = await ctx.prisma.membership.findFirstOrThrow({
      where: { companyId: payerId },
      select: { userId: true },
    });
    const order = await placeServedOrder(ctx, {
      buyerUserId: owner.userId,
      companyId: payerId,
      servedAt: new Date(closesAt.getTime() - 3 * DAY_MS),
      lines: [{ sku: CROISSANT, quantity: 5 }],
    });
    await handOver(ctx, order);
    const author = await corrector();
    // Qui fait le geste sait qu'il applique, sans le droit de la comptabilité.
    expect(
      jsonBody<AdjustmentFourEyesView>(await author.agent.get(`${BASE}/four-eyes`).expect(200)),
    ).toMatchObject({ enabled: false });
    await author.agent.get(FOUR_EYES).expect(403);
    const orders = await ctx.prisma.order.findMany({
      where: { companyId: payerId },
      select: { id: true },
    });
    const point = (agent: ReturnType<typeof staff>, orderIds: readonly string[]) =>
      agent
        .post(`${BASE}/closures/${closesAt.toISOString()}/companies/${payerId}/pointage`)
        .set(INTENT_KEY, freshIntent())
        .send({ orderIds, note: "vu" })
        .expect(204);
    await point(
      staff(),
      orders.map((row) => row.id),
    );

    const preview = jsonBody<DeliveredCorrectionPreviewView>(
      await author.agent
        .post(`${BASE}/orders/${order.id}/delivered-correction/preview`)
        .send({ departing: [{ sku: CROISSANT, quantity: 3 }] })
        .expect(200),
    );
    if (preview.kind !== "correctable") {
      throw new Error(`Aperçu refusé : ${preview.code} — ${preview.message}`);
    }
    const outcome = jsonBody<AdjustmentProposalOutcomeView>(
      await author.agent
        .post(`${BASE}/orders/${order.id}/delivered-correction/proposal`)
        .set(INTENT_KEY, freshIntent())
        .send({
          departing: [{ sku: CROISSANT, quantity: 3 }],
          reasonCode: "shortfall_not_declared",
          reason: "",
          seen: preview.seen,
        })
        .expect(201),
    );
    await ctx.drain();

    expect(outcome).toMatchObject({ applied: true, approval: { alreadyApproved: false } });
    expect(await ctx.prisma.accountingAdjustment.findMany()).toEqual([
      expect.objectContaining({
        orderId: order.id,
        gesture: "delivered_correction",
        staffUserId: author.id,
        proposalId: outcome.id,
        approvedByStaffId: author.id,
        selfApproved: true,
        selfApprovalGround: "four_eyes_off",
      }),
    ]);
    const fallen = await ctx.prisma.orderPointage.findFirstOrThrow({
      where: { orderId: order.id },
    });
    // Le bon corrigé perd son pointage — la correction du solde le fait tomber la première.
    expect(fallen.retractedAt).not.toBeNull();
    // Le second regard : le bon corrigé n'est pas pointé, la facture du mois part
    // sans lui. Son solde est recalé au jour de la correction : il attend sa
    // propre clôture, où son pointage le retiendra.
    const report = await issue(entityId);
    expect(report.issued.map((issued) => issued.payerCompanyId)).toEqual([payerId]);
    const invoiced = await ctx.prisma.invoiceOrder.findMany({ select: { orderId: true } });
    expect(invoiced.map((row) => row.orderId)).not.toContain(order.id);
    // L'auteur de la correction pointe son bon (décidé par Hugo le 2026-12-14).
    await point(author.agent, [order.id]);
    const repointed = await ctx.prisma.orderPointage.findFirstOrThrow({
      where: { orderId: order.id, retractedAt: null },
    });
    expect(repointed.pointedByStaffId).toBe(author.id);
  });
});
