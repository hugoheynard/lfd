/**
 * E2E de **la facture des paiements par carte d'un payeur** (plan
 * `documentation/comptabilite/facturation/plan-facture-carte-regroupee.md`,
 * lot G1 : § 3.1, § 3.2, § 8.5, § 8.6).
 *
 * Ce que seul le vrai serveur prouve : la table append-only, ses CHECK et son
 * déclencheur acceptent ce que le domaine écrit ; « immédiat » se lit sur les
 * commandes carte encaissées sans facture, sous le verrou du payeur ; un
 * client public est refusé avec la phrase de Chorus Pro ; le fait tombe au
 * journal ; le réglage n'écrit ni mode ni moyen.
 *
 * Aucune date absolue : les clôtures attendues se calculent depuis l'instant
 * présent.
 */
import type { PayerCardInvoicingView } from "@lfd/backoffice-contracts";
import { LATEST_DELIVERY_FULFILLMENT } from "./delivery-deadline-fixture.js";
import { jsonBody } from "./e2e-harness.js";
import { createCompany, createUser } from "./factories.js";
import {
  BASE,
  ctx,
  declare,
  lastMonthlyClosure,
  nextMonthlyClosure,
  staff,
  useBillingModeScene,
} from "./billing-mode-scene.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";

useBillingModeScene();

const REASON = "Le client veut une seule facture par mois";
const route = (entityId: string, companyId: string): string =>
  `${BASE}/${entityId}/payers/${companyId}/card-invoicing`;

let orderSeq = 0;

/**
 * Une commande pro payée par carte, sans facture : ce que lit « une commande
 * carte attend-elle sa facture ? ». Écrite par Prisma comme les autres bons
 * semés hors du chemin de passation (dette notée en tête de `factories.ts`).
 */
async function paidByCard(companyId: string): Promise<void> {
  orderSeq += 1;
  const buyer = await createUser(ctx.prisma, { auth0Sub: `card-grouping-${String(orderSeq)}` });
  await ctx.prisma.order.create({
    data: {
      vatMethod: "line_ht",
      orderNumber: `ORD-${String(900_000 + orderSeq)}`,
      companyId,
      billedCompanyId: companyId,
      placedByUserId: buyer.id,
      subtotalCents: 1_000,
      vatCents: 55,
      totalCents: 1_055,
      status: "placed",
      paymentStatus: "paid",
      clientele: "pro",
      fulfillment: LATEST_DELIVERY_FULFILLMENT,
    },
  });
}

async function toGrouped(entityId: string, companyId: string): Promise<PayerCardInvoicingView> {
  await staff()
    .put(route(entityId, companyId))
    .set(INTENT_KEY, freshIntent())
    .send({ grouping: "per_period", reason: REASON })
    .expect(204);
  return jsonBody<PayerCardInvoicingView>(
    await staff().get(route(entityId, companyId)).expect(200),
  );
}

describe("la facture des paiements par carte d'un payeur", () => {
  it("par commande par défaut ; sans commande carte en attente, regroupée tout de suite", async () => {
    const id = await declare();
    const payer = await createCompany(ctx.prisma, { raisonSociale: "Le Nouveau SAS" });
    const before = jsonBody<PayerCardInvoicingView>(
      await staff().get(route(id, payer.id)).expect(200),
    );
    expect(before).toMatchObject({ grouping: "per_order", since: null, scheduled: null });

    const view = await toGrouped(id, payer.id);

    expect(view).toMatchObject({
      grouping: "per_period",
      since: lastMonthlyClosure(),
      scheduled: null,
    });
    const fact = await ctx.prisma.activityEvent.findFirstOrThrow({
      where: { subjectId: payer.id, type: "payer.card_invoicing_changed" },
      select: { payload: true },
    });
    expect(fact.payload).toMatchObject({ immediate: true, to: "per_period", reason: REASON });
    expect(await ctx.prisma.payerBillingMode.count()).toBe(0);
    expect(await ctx.prisma.payerCollectionMeans.count()).toBe(0);
  });

  it("une commande carte encaissée sans facture : programmé à la prochaine clôture ; s'annule avant", async () => {
    const id = await declare();
    const payer = await createCompany(ctx.prisma, { raisonSociale: "L'Habitué SAS" });
    await paidByCard(payer.id);

    const view = await toGrouped(id, payer.id);

    expect(view).toMatchObject({
      grouping: "per_order",
      scheduled: { grouping: "per_period", effectiveAt: nextMonthlyClosure(), reason: REASON },
    });
    // Un rejeu du même geste n'écrit rien.
    await staff()
      .put(route(id, payer.id))
      .set(INTENT_KEY, freshIntent())
      .send({ grouping: "per_period", reason: REASON })
      .expect(204);
    expect(await ctx.prisma.payerCardInvoicing.count()).toBe(1);

    await staff()
      .delete(`${route(id, payer.id)}/scheduled`)
      .set(INTENT_KEY, freshIntent())
      .expect(204);

    const after = jsonBody<PayerCardInvoicingView>(
      await staff().get(route(id, payer.id)).expect(200),
    );
    expect(after).toMatchObject({ grouping: "per_order", scheduled: null });
    const row = await ctx.prisma.payerCardInvoicing.findFirstOrThrow();
    expect(row.cancelledAt).not.toBeNull();
    expect(
      await ctx.prisma.activityEvent.count({
        where: { subjectId: payer.id, type: "payer.card_invoicing_cancelled" },
      }),
    ).toBe(1);
    await staff()
      .delete(`${route(id, payer.id)}/scheduled`)
      .set(INTENT_KEY, freshIntent())
      .expect(409);
  });

  it("refuse le regroupement à un client public (409), avec la phrase de Chorus Pro", async () => {
    const id = await declare();
    const school = await createCompany(ctx.prisma, { raisonSociale: "Mairie de Chambéry" });
    await ctx.prisma.company.update({
      where: { id: school.id },
      data: { formeJuridique: "public_local_authority" },
    });

    const refused = await staff()
      .put(route(id, school.id))
      .set(INTENT_KEY, freshIntent())
      .send({ grouping: "per_period", reason: REASON })
      .expect(409);

    expect(jsonBody<{ code: string; message: string }>(refused)).toMatchObject({
      code: "accounting.card_invoicing.public_payer",
      message: expect.stringContaining(
        "Un client public reçoit ses factures par Chorus Pro, à chaque commande ; le regroupement n'y est pas ouvert",
      ) as unknown,
    });
    expect(await ctx.prisma.payerCardInvoicing.count()).toBe(0);
  });

  it("refuse un motif vide (400) et un réglage inconnu (400)", async () => {
    const id = await declare();
    const payer = await createCompany(ctx.prisma, { raisonSociale: "Sans Motif SAS" });
    const blank = await staff()
      .put(route(id, payer.id))
      .set(INTENT_KEY, freshIntent())
      .send({ grouping: "per_period", reason: "  " })
      .expect(400);
    expect(jsonBody<{ code: string }>(blank).code).toBe(
      "accounting.card_invoicing.reason_required",
    );
    await staff()
      .put(route(id, payer.id))
      .set(INTENT_KEY, freshIntent())
      .send({ grouping: "monthly", reason: REASON })
      .expect(400);
    expect(await ctx.prisma.payerCardInvoicing.count()).toBe(0);
  });

  it("la table refuse d'effacer ou de réécrire un segment (append-only)", async () => {
    const id = await declare();
    const payer = await createCompany(ctx.prisma, { raisonSociale: "L'Immuable SAS" });
    await toGrouped(id, payer.id);
    const row = await ctx.prisma.payerCardInvoicing.findFirstOrThrow();

    await expect(ctx.prisma.payerCardInvoicing.delete({ where: { id: row.id } })).rejects.toThrow(
      /append_only/u,
    );
    await expect(
      ctx.prisma.payerCardInvoicing.update({
        where: { id: row.id },
        data: { grouping: "per_order" },
      }),
    ).rejects.toThrow(/append_only/u);
  });

  it("404 pour un compte inconnu", async () => {
    const id = await declare();
    await staff().get(route(id, "cmp_inconnu")).expect(404);
  });
});
