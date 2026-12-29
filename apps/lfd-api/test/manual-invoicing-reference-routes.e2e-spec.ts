/**
 * E2E des **routes du référentiel de la facture libre** (`plan-facture-libre.md`,
 * § 2.6 ter, § 2.8) : les activités et leurs comptes datés (Finance), les
 * articles, les réglages d'une société — et le mur des droits.
 *
 * Ce que seul le vrai SQL prouve : l'activité et son fait partent ensemble ;
 * une version de compte ne s'antidate pas au jour de Paris de l'horloge ;
 * le code d'un article reste unique, archivés compris. Les activités de la
 * suite sont retirées à la fin : la table est préservée par le harnais.
 */
import { instantToLocal } from "@lfd/contracts";

import { AdminTokenVerifier } from "../src/platform/auth/admin-token.verifier.js";
import { setUpEntity } from "./collection-returns-scene.js";
import { bootstrapE2e, daysAgo, jsonBody, type E2eContext } from "./e2e-harness.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";

const ACTIVITIES = "/admin/accounting/activities";
const ARTICLES = "/admin/accounting/manual-invoice-articles";
const SETTINGS = "/admin/accounting/manual-invoice-settings";
/** Le préfixe des activités de la suite, que le nettoyage retire. */
const SUITE_PREFIX = "E2E référentiel ";

const stubAdminVerifier = {
  verify: (token: string): Promise<{ subject: string; scopes: string[] }> =>
    Promise.resolve({ subject: token, scopes: [] }),
};

let ctx: E2eContext;

beforeAll(async () => {
  ctx = await bootstrapE2e({
    overrides: [{ token: AdminTokenVerifier, value: stubAdminVerifier }],
  });
});

afterAll(async () => {
  await ctx.reset();
  await removeSuiteActivities();
  await ctx.close();
});

beforeEach(async () => {
  await ctx.reset();
});

function staff(): ReturnType<E2eContext["asSub"]> {
  return ctx.asSub("staff-e2e");
}

/**
 * Les activités de la suite, retirées : leurs comptes sont figés par un
 * déclencheur — seul un rôle de réplication le contourne, pour ce nettoyage.
 */
async function removeSuiteActivities(): Promise<void> {
  const pattern = `${SUITE_PREFIX}%`;
  await ctx.prisma.$transaction([
    ctx.prisma.$executeRaw`SET LOCAL session_replication_role = replica`,
    ctx.prisma
      .$executeRaw`DELETE FROM "public"."accounting_activity_accounts" WHERE "activity_id" IN (SELECT "id" FROM "public"."accounting_activity" WHERE "name" LIKE ${pattern})`,
    ctx.prisma.$executeRaw`DELETE FROM "public"."accounting_activity" WHERE "name" LIKE ${pattern}`,
  ]);
}

async function communicationStaff(): Promise<ReturnType<E2eContext["asSub"]>> {
  await ctx.prisma.staffUser.create({
    data: {
      firstName: "Test",
      lastName: "communication",
      email: "communication@lfc.test",
      role: "communication",
      status: "active",
      auth0Id: "staff-communication",
    },
  });
  return ctx.asSub("staff-communication");
}

async function openActivity(name: string): Promise<string> {
  const response = await staff()
    .post(ACTIVITIES)
    .set(INTENT_KEY, freshIntent())
    .send({ name: `${SUITE_PREFIX}${name}` })
    .expect(201);
  return jsonBody<{ id: string }>(response).id;
}

const today = (): string => instantToLocal(new Date()).day;

describe("les activités (Finance)", () => {
  it("ouvre une activité, lui ajoute un compte du jour, et la liste avec ses versions", async () => {
    const id = await openActivity(`liste ${freshIntent()}`);

    await staff()
      .post(`${ACTIVITIES}/${id}/accounts`)
      .set(INTENT_KEY, freshIntent())
      .send({ ratePercent: 20, account: "706100", effectiveFrom: today() })
      .expect(204);

    const list = jsonBody<{ activities: { id: string; accounts: unknown[] }[] }>(
      await staff().get(ACTIVITIES).expect(200),
    );
    expect(list.activities.find((activity) => activity.id === id)?.accounts).toEqual([
      { ratePercent: 20, account: "706100", effectiveFrom: today() },
    ]);
    expect(list.activities.map((activity) => activity.id)).toContain("btob-sales-pf");
    await expect(
      ctx.prisma.activityEvent.count({
        where: {
          type: { in: ["accounting_activity.opened", "accounting_activity.account_added"] },
        },
      }),
    ).resolves.toBe(2);
  });

  /** Le cabinet donne le compte après la première vente : elle doit pouvoir partir. */
  it("laisse remonter le premier compte d'un taux", async () => {
    const id = await openActivity(`premier ${freshIntent()}`);
    await staff()
      .post(`${ACTIVITIES}/${id}/accounts`)
      .set(INTENT_KEY, freshIntent())
      .send({
        ratePercent: 10,
        account: "706200",
        effectiveFrom: instantToLocal(new Date(daysAgo(15))).day,
      })
      .expect(204);
  });

  it("ne donne aucun compte à « Hors circuits » (409), la base non plus", async () => {
    const refused = await staff()
      .post(`${ACTIVITIES}/outside-ledger/accounts`)
      .set(INTENT_KEY, freshIntent())
      .send({ ratePercent: 20, account: "706100", effectiveFrom: today() })
      .expect(409);
    expect(jsonBody<{ code: string }>(refused).code).toBe("accounting.activity.without_accounts");
    await expect(
      ctx.prisma
        .$executeRaw`INSERT INTO "public"."accounting_activity_accounts" ("activity_id", "vat_rate_percent", "effective_from", "account") VALUES ('outside-ledger', 20, CURRENT_DATE, '706100')`,
    ).rejects.toThrow(/accounting_activity_accounts_ledger_only/u);
  });

  it("refuse une version antidatée (400) et une seconde du même taux le même jour (409)", async () => {
    const id = await openActivity(`refus ${freshIntent()}`);
    const add = (body: object) =>
      staff().post(`${ACTIVITIES}/${id}/accounts`).set(INTENT_KEY, freshIntent()).send(body);

    await add({ ratePercent: 20, account: "706100", effectiveFrom: today() }).expect(204);
    const backdated = await add({
      ratePercent: 20,
      account: "706100",
      effectiveFrom: instantToLocal(new Date(daysAgo(1))).day,
    }).expect(400);
    expect(jsonBody<{ code: string }>(backdated).code).toBe(
      "accounting.activity.account_backdated",
    );

    const twice = await add({ ratePercent: 20, account: "706200", effectiveFrom: today() }).expect(
      409,
    );
    expect(jsonBody<{ code: string }>(twice).code).toBe(
      "accounting.activity.account_already_dated",
    );
  });

  it("refuse un nom déjà pris (409)", async () => {
    const name = `doublon ${freshIntent()}`;
    await openActivity(name);

    const refusal = await staff()
      .post(ACTIVITIES)
      .set(INTENT_KEY, freshIntent())
      .send({ name: `${SUITE_PREFIX}${name}` })
      .expect(409);
    expect(jsonBody<{ code: string }>(refusal).code).toBe("accounting.activity.name_taken");
  });
});

describe("les articles", () => {
  const ARTICLE = {
    code: "coffret",
    label: "Coffret",
    unitCode: "H87",
    defaultUnitPriceMillicents: 2_000_000,
    vatRatePercent: 5.5,
    activityId: "btob-sales-pf",
  };

  it("crée, modifie, archive (caché de la liste par défaut) puis restaure", async () => {
    const { id } = jsonBody<{ id: string }>(
      await staff().post(ARTICLES).set(INTENT_KEY, freshIntent()).send(ARTICLE).expect(201),
    );
    const { code: _code, ...body } = ARTICLE;
    await staff()
      .put(`${ARTICLES}/${id}`)
      .set(INTENT_KEY, freshIntent())
      .send({ ...body, label: "Coffret garni" })
      .expect(204);
    await staff().post(`${ARTICLES}/${id}/archive`).set(INTENT_KEY, freshIntent()).expect(204);

    const active = jsonBody<{ articles: unknown[] }>(await staff().get(ARTICLES).expect(200));
    const all = jsonBody<{
      articles: { code: string; label: string; archivedAt: string | null }[];
    }>(await staff().get(ARTICLES).query({ archived: "true" }).expect(200));
    expect(active.articles).toEqual([]);
    expect(all.articles).toEqual([
      expect.objectContaining({ code: "COFFRET", label: "Coffret garni" }),
    ]);
    expect(all.articles[0]?.archivedAt).not.toBeNull();

    await staff().post(`${ARTICLES}/${id}/restore`).set(INTENT_KEY, freshIntent()).expect(204);
    const restored = jsonBody<{ articles: unknown[] }>(await staff().get(ARTICLES).expect(200));
    expect(restored.articles).toHaveLength(1);
  });

  it("refuse un code déjà pris (409) et une activité inconnue (404)", async () => {
    await staff().post(ARTICLES).set(INTENT_KEY, freshIntent()).send(ARTICLE).expect(201);

    const taken = await staff()
      .post(ARTICLES)
      .set(INTENT_KEY, freshIntent())
      .send(ARTICLE)
      .expect(409);
    expect(jsonBody<{ code: string }>(taken).code).toBe(
      "accounting.manual_invoice_article.code_taken",
    );
    await staff()
      .post(ARTICLES)
      .set(INTENT_KEY, freshIntent())
      .send({ ...ARTICLE, code: "AUTRE", activityId: "inconnue" })
      .expect(404);
  });
});

describe("les réglages de la facture libre d'une société", () => {
  const SET = {
    paymentDueDays: 15,
    defaultPaymentChoice: "transfer",
    quoteValidityDays: 20,
    sundryCustomersLedgerCode: "CDIVERS",
  };

  it("rend les défauts, puis les réglages posés ; refuse un code hors forme (400)", async () => {
    const entityId = await setUpEntity(staff);

    await expect(
      staff()
        .get(`${SETTINGS}/${entityId}`)
        .expect(200)
        .then((r) => jsonBody<object>(r)),
    ).resolves.toMatchObject({ paymentDueDays: 30, sundryCustomersLedgerCode: null });
    await staff().put(`${SETTINGS}/${entityId}`).send(SET).expect(204);
    await expect(
      staff()
        .get(`${SETTINGS}/${entityId}`)
        .expect(200)
        .then((r) => jsonBody<object>(r)),
    ).resolves.toMatchObject({ legalEntityId: entityId, ...SET });

    await staff()
      .put(`${SETTINGS}/${entityId}`)
      .send({ ...SET, sundryCustomersLedgerCode: "411000" })
      .expect(400);
    await staff().get(`${SETTINGS}/inconnue`).expect(404);
  });
});

describe("le mur des droits", () => {
  it("refuse les activités et les réglages sans company_finance, les articles sans manual_invoices (403)", async () => {
    const outsider = await communicationStaff();

    await outsider.get(ACTIVITIES).expect(403);
    await outsider.post(ACTIVITIES).set(INTENT_KEY, freshIntent()).send({ name: "X" }).expect(403);
    await outsider.get(`${SETTINGS}/le_1`).expect(403);
    await outsider.get(ARTICLES).expect(403);
  });
});
