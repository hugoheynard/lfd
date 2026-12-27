/**
 * E2E de **l'accord du paiement au compte avec son moyen**
 * (`documentation/comptabilite/plan-paiement-au-compte-en-procedure.md`).
 *
 * Ce que seul le vrai serveur prouve : l'accord et le moyen s'écrivent ensemble
 * ou pas du tout ; l'index et le déclencheur de la base admettent la correction ;
 * celui qui accorde n'a que le droit sociétés ; et confirmer le prélèvement ne
 * change la lecture d'aucun client.
 */
import type { StaffResource } from "@lfd/backoffice-contracts";
import type { InitialCollectionMeansView, PayerMeansToConfirm } from "@lfd/backoffice-contracts";
import type { PayerCollectionMeansView } from "@lfd/contracts";

import {
  BASE,
  ctx,
  declare,
  mandated,
  nextMonthlyClosure,
  ordered,
  staff,
  useBillingModeScene,
} from "./billing-mode-scene.js";
import { daysAgo, jsonBody } from "./e2e-harness.js";
import { createCompany } from "./factories.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";

useBillingModeScene();

const SALES = "staff-commercial";
const SALES_RIGHTS: readonly {
  resource: StaffResource;
  action: "read" | "write";
  effect: "allow" | "deny";
}[] = [
  { resource: "b2b_companies", action: "read", effect: "allow" },
  { resource: "b2b_companies", action: "write", effect: "allow" },
  { resource: "b2b_accounting", action: "read", effect: "deny" },
  { resource: "b2b_collection_means", action: "write", effect: "deny" },
];

/** Celui qui accorde : le droit sociétés, et rien de comptable. */
beforeEach(async () => {
  const member = await ctx.prisma.staffUser.create({
    data: {
      firstName: "Test",
      lastName: "Commercial",
      email: "commercial@lfc.test",
      role: "communication",
      status: "active",
      auth0Id: SALES,
    },
  });
  for (const grant of SALES_RIGHTS) {
    await ctx.prisma.staffPermissionOverride.create({ data: { staffUserId: member.id, ...grant } });
  }
});

const grant = (companyId: string, body: object) =>
  ctx.asSub(SALES).patch(`/admin/companies/${companyId}/granted-terms`).send(body);
const GRANTED = { grantedTerms: ["monthly"] };
const initialRoute = (companyId: string) =>
  `/admin/companies/${companyId}/collection-means/initial`;

async function initial(companyId: string): Promise<InitialCollectionMeansView> {
  return jsonBody<InitialCollectionMeansView>(
    await ctx.asSub(SALES).get(initialRoute(companyId)).expect(200),
  );
}

async function termsOf(companyId: string): Promise<readonly string[]> {
  const row = await ctx.prisma.company.findUniqueOrThrow({
    where: { id: companyId },
    select: { grantedTerms: true },
  });
  return row.grantedTerms;
}

async function living(companyId: string): Promise<readonly string[]> {
  const rows = await ctx.prisma.payerCollectionMeans.findMany({
    where: { payerCompanyId: companyId, cancelledAt: null },
  });
  return rows.map((row) => row.means);
}

describe("accorder le paiement au compte avec un moyen", () => {
  it("pose l'accord et le moyen en un geste, la carte par lien comprise ; un rejeu n'écrit rien", async () => {
    const id = await declare();
    const payer = await createCompany(ctx.prisma, {
      raisonSociale: "Le Neuf SAS",
      status: "active",
    });
    expect(await initial(payer.id)).toEqual({
      requiresChoice: true,
      onAccount: false,
      chosen: [],
      choices: ["sepa_debit", "bank_transfer", "card_link"],
      toConfirm: false,
    });

    await grant(payer.id, { ...GRANTED, collectionMeans: "card_link" }).expect(204);
    await grant(payer.id, { ...GRANTED, collectionMeans: "card_link" }).expect(204);

    expect(await termsOf(payer.id)).toEqual(["monthly"]);
    expect(await living(payer.id)).toEqual(["card_link"]);
    expect(await initial(payer.id)).toMatchObject({
      onAccount: true,
      chosen: [{ legalEntityId: id, means: "card_link", effectiveAt: null }],
      toConfirm: false,
    });
    expect(
      await ctx.prisma.activityEvent.count({
        where: { subjectId: payer.id, type: "payer.collection_means_changed" },
      }),
    ).toBe(1);
  });

  it("signale le moyen à choisir sur la fiche, puis le mandat une fois le prélèvement choisi", async () => {
    await declare();
    const payer = await createCompany(ctx.prisma, { status: "active" });
    await ctx.prisma.company.update({
      where: { id: payer.id },
      data: { grantedTerms: ["monthly"] },
    });
    const missing = async (): Promise<unknown> =>
      jsonBody<{ warnings: { kind: string }[] }>(
        await ctx.asSub(SALES).get(`/admin/companies/${payer.id}`).expect(200),
      ).warnings.find((warning) => warning.kind === "mandat_absent");

    expect(await missing()).toEqual({ kind: "mandat_absent", since: null, meansToChoose: true });
    await ctx.asSub(SALES).put(initialRoute(payer.id)).send({ means: "sepa_debit" }).expect(204);
    expect(await missing()).toEqual({ kind: "mandat_absent", since: null });
    await ctx.asSub(SALES).put(initialRoute(payer.id)).send({ means: "card_link" }).expect(204);
    expect(await missing()).toBeUndefined();
  });

  it("refuse un nouvel accord sans moyen (400), et n'accorde rien", async () => {
    await declare();
    const payer = await createCompany(ctx.prisma, { status: "active" });
    const refused = await grant(payer.id, GRANTED).expect(400);
    expect(refused.body).toMatchObject({ code: "accounting.collection_means.required" });
    expect(await termsOf(payer.id)).toEqual([]);
    await grant(payer.id, { grantedTerms: [], collectionMeans: "sepa_debit" }).expect(400);
  });

  it("refuse sans entité en service (409), et n'accorde rien", async () => {
    const payer = await createCompany(ctx.prisma, { status: "active" });
    await grant(payer.id, { ...GRANTED, collectionMeans: "sepa_debit" }).expect(409);
    expect(await termsOf(payer.id)).toEqual([]);
  });

  it("corrige tout de suite le moyen d'un client qui n'a pas commandé", async () => {
    await declare();
    const payer = await createCompany(ctx.prisma, { status: "active" });
    await grant(payer.id, { ...GRANTED, collectionMeans: "sepa_debit" }).expect(204);
    await ctx.asSub(SALES).put(initialRoute(payer.id)).send({ means: "bank_transfer" }).expect(204);
    expect(await living(payer.id)).toEqual(["bank_transfer"]);
  });

  it("un site facturé chez son principal s'accorde sans moyen", async () => {
    await declare();
    const principal = await createCompany(ctx.prisma, { raisonSociale: "Groupe SAS" });
    const site = await createCompany(ctx.prisma, { raisonSociale: "Site SAS", status: "active" });
    await ctx.prisma.company.update({
      where: { id: site.id },
      data: { parentCompanyId: principal.id },
    });
    await ctx.prisma.companyFollow.create({
      data: {
        companyId: site.id,
        parentId: principal.id,
        aspect: "billing",
        validFrom: new Date(daysAgo(30)),
        validTo: null,
      },
    });
    await grant(site.id, GRANTED).expect(204);
    expect(await living(site.id)).toEqual([]);
    expect((await initial(site.id)).requiresChoice).toBe(false);
  });
});

describe("ce qui revient à la comptabilité", () => {
  /** Régression de conception (vitruve, 2026-12-22) : retirer puis rendre l'accord arrêtait un prélèvement. */
  it("un client prélevé ne sort pas du prélèvement en lui rendant l'accord", async () => {
    const id = await declare();
    const payer = await createCompany(ctx.prisma, { status: "active" });
    await mandated(id, payer.id);
    expect((await initial(payer.id)).choices).toEqual(["sepa_debit"]);

    const refused = await grant(payer.id, {
      ...GRANTED,
      collectionMeans: "bank_transfer",
    }).expect(409);

    expect(refused.body).toMatchObject({
      code: "accounting.collection_means.first_choice_needs_accounting",
    });
    expect(await termsOf(payer.id)).toEqual([]);
    expect(await living(payer.id)).toEqual([]);
    await grant(payer.id, { ...GRANTED, collectionMeans: "sepa_debit" }).expect(204);
  });

  it("un client qui a commandé sans choisir son mode passe au virement à la même clôture", async () => {
    const id = await declare();
    const payer = await createCompany(ctx.prisma, { status: "active" });
    await ordered(payer.id);
    await staff()
      .put(`/admin/companies/${payer.id}/billing-mode/initial`)
      .set(INTENT_KEY, freshIntent())
      .send({ legalEntityId: id, mode: "weekly" })
      .expect(204);

    await staff()
      .put(`${BASE}/${id}/payers/${payer.id}/collection-means`)
      .set(INTENT_KEY, freshIntent())
      .send({ means: "bank_transfer", reason: "À sa demande" })
      .expect(204);

    const view = jsonBody<PayerCollectionMeansView>(
      await staff().get(`${BASE}/${id}/payers/${payer.id}/collection-means`).expect(200),
    );
    expect(view).toMatchObject({
      means: "sepa_debit",
      scheduled: { means: "bank_transfer", effectiveAt: nextMonthlyClosure() },
    });
    expect((await initial(payer.id)).chosen).toEqual([
      { legalEntityId: id, means: "bank_transfer", effectiveAt: nextMonthlyClosure() },
    ]);
  });
});

describe("« moyen à confirmer »", () => {
  it("liste un client au compte sans choix ni mandat ; confirmer l'en sort sans changer sa lecture", async () => {
    const id = await declare();
    const silent = await createCompany(ctx.prisma, {
      raisonSociale: "Le Muet SAS",
      status: "active",
    });
    const signed = await createCompany(ctx.prisma, {
      raisonSociale: "Le Signé SAS",
      status: "active",
    });
    await ctx.prisma.company.updateMany({
      where: { id: { in: [silent.id, signed.id] } },
      data: { grantedTerms: ["monthly"] },
    });
    await mandated(id, signed.id);
    await ordered(silent.id);
    const list = async () =>
      jsonBody<readonly PayerMeansToConfirm[]>(
        await staff().get(`${BASE}/${id}/payers/means-to-confirm`).expect(200),
      );
    const read = async () =>
      jsonBody<PayerCollectionMeansView>(
        await staff().get(`${BASE}/${id}/payers/${silent.id}/collection-means`).expect(200),
      );

    // Le filtre de Comptes clients, sous le droit sociétés : même règle, toutes entités.
    const everywhere = async () =>
      jsonBody<readonly PayerMeansToConfirm[]>(
        await ctx.asSub(SALES).get("/admin/companies/collection-means/to-confirm").expect(200),
      );
    expect((await everywhere()).map((payer) => payer.companyId)).toEqual([silent.id]);

    expect((await list()).map((payer) => payer.companyId)).toEqual([silent.id]);
    expect(await initial(silent.id)).toMatchObject({ toConfirm: true, choices: ["sepa_debit"] });
    const before = await read();

    await ctx.asSub(SALES).put(initialRoute(silent.id)).send({ means: "sepa_debit" }).expect(204);

    expect(await list()).toEqual([]);
    expect(await everywhere()).toEqual([]);
    const after = await read();
    expect(before.since).toBeNull();
    expect(after).toMatchObject({ means: before.means, scheduled: null });
    expect(after.since).not.toBeNull();
  });

  it("ne se confirme pas pour un client qui n'est pas au compte (409)", async () => {
    await declare();
    const payer = await createCompany(ctx.prisma, { status: "active" });
    await ctx.asSub(SALES).put(initialRoute(payer.id)).send({ means: "sepa_debit" }).expect(409);
  });
});
