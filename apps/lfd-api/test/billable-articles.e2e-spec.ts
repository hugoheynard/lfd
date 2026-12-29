/**
 * E2E des **articles du catalogue dans la facture libre**
 * (`documentation/comptabilite/facturation/plan-articles-de-la-facture-libre.md`,
 * lot A1).
 *
 * Ce que seule la vraie application prouve : le prix proposé pour un client est
 * celui de son rayon, mercuriale comprise ; un pro ponctuel ne reçoit jamais
 * une promotion des particuliers ; un article réservé à un autre compte ne sort
 * pas ; et le tarif d'un client demande le droit de lire la tarification.
 *
 * Les dates sont relatives à maintenant (`daysAgo`).
 */
import type { ShopCatalogueView } from "@lfd/contracts";
import type {
  BillableArticlePricesView,
  BillableArticlesView,
  PricedBillableArticleView,
  RoleGrant,
} from "@lfd/backoffice-contracts";
import { htMillicentsOf } from "@lfd/pim-contracts";

import { PricingMaterialsCache } from "../src/lafoliecoffee/pricing/infrastructure/pricing-materials.cache.js";
import { CompanyStatus, CustomerRole } from "../src/platform/database/client/client.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, daysAgo, E2E_STAFF_SUB, jsonBody, type E2eContext } from "./e2e-harness.js";
import { attachTo, createCompany, createUser } from "./factories.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";
import { onlyVariant, posePromotion, promotionTerms } from "./promotion-fixtures.js";

const ROUTE = "/admin/accounting/manual-invoices/articles";
const CROISSANT = "VIE-001-1";
const WEIGHED = "VIE-002-1";
const RESERVED = "PAI-001-1";
const MEMBER = "auth0|facture-libre";
const PIECE = 1_000;

let ctx: E2eContext;
let company = "";

beforeAll(async () => {
  ctx = await bootstrapE2e({ overrides: [ADMIN_VERIFIER_OVERRIDE] });
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await ctx.reset();
  company = (await createCompany(ctx.prisma, { status: CompanyStatus.active })).id;
  const user = await createUser(ctx.prisma, { auth0Sub: MEMBER });
  await attachTo(ctx.prisma, user.id, company, CustomerRole.owner);
  await ctx.prisma.$executeRawUnsafe("SELECT public.bascule_des_promotions()");
  ctx.app.get(PricingMaterialsCache).invalidate();
});

type Agent = ReturnType<E2eContext["asSub"]>;
const staff = (): Agent => ctx.asSub(E2E_STAFF_SUB);

async function thirtyOff(): Promise<void> {
  await staff()
    .post(`/admin/pricing/companies/${company}/mercuriale`)
    .set(INTENT_KEY, freshIntent())
    .send({
      label: "Remise générale",
      validFrom: daysAgo(30),
      validTo: null,
      lines: [],
      generalDiscount: { mode: "all_except", baseBp: 3_000, rules: [] },
    })
    .expect(201);
}

async function prices(
  family: "company" | "one-off",
  body: object,
): Promise<BillableArticlePricesView["prices"]> {
  const response = await staff().post(`${ROUTE}/${family}/prices`).send(body).expect(200);
  return jsonBody<BillableArticlePricesView>(response).prices;
}

async function priceOf(
  family: "company" | "one-off",
  body: object,
): Promise<PricedBillableArticleView> {
  const [price] = await prices(family, body);
  if (price?.status !== "priced") {
    throw new Error(`Article sans prix : ${price?.reason ?? "aucune réponse"}`);
  }
  return price;
}

const croissants = (pieces: number) => [
  { reference: CROISSANT, quantityThousandths: pieces * PIECE },
];

describe("le prix d'un client", () => {
  it("est celui de son rayon, remise générale comprise une seule fois", async () => {
    await thirtyOff();
    const shelf = jsonBody<ShopCatalogueView>(
      await ctx.asSub(MEMBER).get("/shop/catalogue/mine").expect(200),
    );

    const price = await priceOf("company", { companyId: company, lines: croissants(1) });

    expect(price.unitPriceMillicents).toBe(
      shelf.items.find(({ sku }) => sku === CROISSANT)?.unitPriceMillicents,
    );
    expect(price.unitPriceMillicents).toBe(Math.round(price.listPriceMillicents * 0.7));
    expect(price).toMatchObject({ source: "folie_coffee", unitCode: "H87", vatRatePercent: 5.5 });
  });

  it("ne dépend pas de l'entité émettrice : la nommer ne change rien", async () => {
    await thirtyOff();
    const alone = await priceOf("company", { companyId: company, lines: croissants(1) });
    const named = await priceOf("company", {
      companyId: company,
      legalEntityId: "une-autre-entite",
      lines: croissants(1),
    });
    expect(named).toEqual(alone);
  });

  it("rend une réponse par article : cumul, fraction de pièce, article inconnu", async () => {
    const answer = await prices("company", {
      companyId: company,
      lines: [
        ...croissants(60),
        { reference: RESERVED, quantityThousandths: 1_500 },
        ...croissants(60),
        { reference: "INCONNU", quantityThousandths: PIECE },
      ],
    });
    expect(answer.map(({ reference, status }) => [reference, status])).toEqual([
      [CROISSANT, "priced"],
      [RESERVED, "unpriced"],
      ["INCONNU", "unpriced"],
    ]);
  });

  it("refuse un client inconnu (404) et un compte fermé (409)", async () => {
    await staff()
      .post(`${ROUTE}/company/prices`)
      .send({ companyId: "inconnu", lines: croissants(1) })
      .expect(404);
    await ctx.prisma.company.update({
      where: { id: company },
      data: { status: CompanyStatus.terminated },
    });
    await staff()
      .post(`${ROUTE}/company/prices`)
      .send({ companyId: company, lines: croissants(1) })
      .expect(409);
  });
});

describe("le prix d'un acheteur ponctuel", () => {
  it("un pro ne reçoit pas la promotion des particuliers, un particulier si", async () => {
    const business = { buyer: { kind: "business" }, lines: croissants(1) };
    const person = { buyer: { kind: "person" }, lines: croissants(1) };
    const before = {
      business: await priceOf("one-off", business),
      person: await priceOf("one-off", person),
    };
    await posePromotion(
      staff(),
      promotionTerms({
        audiences: [{ kind: "individuals", companyId: null }],
        scope: onlyVariant(CROISSANT),
      }),
    );
    ctx.app.get(PricingMaterialsCache).invalidate();

    const pro = await priceOf("one-off", business);
    expect(pro.unitPriceMillicents).toBe(before.business.unitPriceMillicents);
    expect(pro.unitPriceMillicents).toBe(pro.listPriceMillicents);
    expect((await priceOf("one-off", person)).unitPriceMillicents).toBeLessThan(
      before.person.unitPriceMillicents,
    );
  });

  it("au poids, le prix est au kilo et la quantité se lit en grammes", async () => {
    const htMillicents = htMillicentsOf(4_220, 5.5);
    if (htMillicents === null) {
      throw new Error("Étiquette sans hors taxe.");
    }
    await ctx.prisma.catalogItem.update({
      where: { sku: WEIGHED },
      data: {
        saleUnit: "weight",
        weightStepGrams: 50,
        weightMinGrams: null,
        publicTtcCents: 4_220,
        publicByContext: { takeaway: { vatRatePercent: 5.5, htMillicents } },
      },
    });
    const price = await priceOf("one-off", {
      buyer: { kind: "business" },
      lines: [{ reference: WEIGHED, quantityThousandths: 1_250 }],
    });
    expect(price.unitCode).toBe("KGM");
  });

  it("refuse un ponctuel inconnu (404)", async () => {
    await staff()
      .post(`${ROUTE}/one-off/prices`)
      .send({ buyer: { kind: "existing", oneOffBuyerId: "inconnu" }, lines: croissants(1) })
      .expect(404);
  });
});

describe("la recherche", () => {
  async function found(family: "company" | "one-off", body: object): Promise<string[]> {
    const response = await staff().post(`${ROUTE}/${family}/search`).send(body).expect(200);
    return jsonBody<BillableArticlesView>(response).articles.map(({ reference }) => reference);
  }

  it("trouve par le nom comme par la référence", async () => {
    await expect(found("company", { companyId: company, text: "CROISS" })).resolves.toContain(
      CROISSANT,
    );
    await expect(
      found("one-off", { buyer: { kind: "person" }, text: CROISSANT }),
    ).resolves.toContain(CROISSANT);
  });

  it("tait un article réservé à un autre compte, et le montre à son titulaire", async () => {
    await staff().put(`/admin/catalog/${RESERVED}/reservations/${company}`).expect(204);
    await staff()
      .put(`/admin/catalog/${RESERVED}/reserved-visibility`)
      .send({ visibility: "visible_locked" })
      .expect(204);
    const other = (await createCompany(ctx.prisma, { status: CompanyStatus.active })).id;

    await expect(found("company", { companyId: company, text: RESERVED })).resolves.toEqual([
      RESERVED,
    ]);
    await expect(found("company", { companyId: other, text: RESERVED })).resolves.toEqual([]);
    await expect(
      found("one-off", { buyer: { kind: "business" }, text: RESERVED }),
    ).resolves.toEqual([]);
  });
});

describe("le droit de voir le tarif d'un client", () => {
  it("les factures libres seules ouvrent le ponctuel, pas le client", async () => {
    const grants: readonly RoleGrant[] = [{ resource: "manual_invoices", action: "read" }];
    await staff()
      .post("/admin/staff-roles")
      .send({ key: "factures-seules", label: "factures-seules", grants })
      .expect(201);
    await ctx.prisma.staffUser.create({
      data: {
        firstName: "Test",
        lastName: "factures-seules",
        email: "factures-seules@lfc.test",
        role: null,
        roleKey: "factures-seules",
        status: "active",
        auth0Id: "staff-factures-seules",
      },
    });
    const limited = ctx.asSub("staff-factures-seules");

    await limited
      .post(`${ROUTE}/one-off/prices`)
      .send({ buyer: { kind: "business" }, lines: croissants(1) })
      .expect(200);
    await limited
      .post(`${ROUTE}/company/prices`)
      .send({ companyId: company, lines: croissants(1) })
      .expect(403);
    await limited
      .post(`${ROUTE}/company/search`)
      .send({ companyId: company, text: "croissant" })
      .expect(403);
  });
});
