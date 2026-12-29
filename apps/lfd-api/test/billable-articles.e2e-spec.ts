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
  ManualInvoiceDetailView,
  ManualQuoteDetailView,
  PricedBillableArticleView,
  RoleGrant,
} from "@lfd/backoffice-contracts";
import { instantToLocal } from "@lfd/contracts";
import { htMillicentsOf } from "@lfd/pim-contracts";

import { PricingMaterialsCache } from "../src/lafoliecoffee/pricing/infrastructure/pricing-materials.cache.js";
import { CompanyStatus, CustomerRole } from "../src/platform/database/client/client.js";
import { setUpEntity } from "./collection-returns-scene.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, daysAgo, E2E_STAFF_SUB, jsonBody, type E2eContext } from "./e2e-harness.js";
import { addBillingAddress, attachTo, createCompany, createUser } from "./factories.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";
import { exportedCsv, ledgerExports } from "./ledger-export-gesture.js";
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

describe("un devis et sa facture, sans activité, au prix du client", () => {
  const QUOTES = "/admin/accounting/manual-quotes";

  async function created(path: string, body: object): Promise<string> {
    const response = await staff().post(path).set(INTENT_KEY, freshIntent()).send(body).expect(201);
    return jsonBody<{ id: string }>(response).id;
  }

  /**
   * Le premier cas réel (Hugo, 2026-12-29) : un article du catalogue au tarif du
   * client, et une ligne libre, sur le même devis.
   */
  it("fige le prix au devis, que la facture reprend après un changement de tarif", async () => {
    const entityId = await setUpEntity(staff);
    await addBillingAddress(ctx.prisma, company);
    await ctx.prisma.company.update({
      where: { id: company },
      data: { vatNumber: "FR40303265045" },
    });
    const proposed = await priceOf("company", { companyId: company, lines: croissants(100) });
    const quoteId = await created(QUOTES, {
      legalEntityId: entityId,
      buyer: { kind: "company", companyId: company },
      deliveredOn: instantToLocal(new Date()).day,
      payment: { choice: "transfer" },
      entries: [
        {
          kind: "line",
          line: {
            catalogue: { source: "folie_coffee", reference: CROISSANT, priceOrigin: "buyer" },
            label: proposed.label,
            unitCode: proposed.unitCode,
            quantityThousandths: 100 * PIECE,
            unitPriceMillicents: proposed.unitPriceMillicents,
            vatRate: proposed.vatRatePercent,
          },
        },
        {
          kind: "line",
          line: {
            label: "Buffet chaud",
            quantityThousandths: PIECE,
            unitPriceMillicents: 25_000_000,
            vatRate: 10,
          },
        },
      ],
    });
    const quote = jsonBody<ManualQuoteDetailView>(
      await staff().get(`${QUOTES}/${quoteId}`).expect(200),
    );
    expect(quote.payload.activityId).toBeUndefined();
    expect(quote.payload.entries[0]).toMatchObject({
      line: { catalogue: { reference: CROISSANT, priceOrigin: "buyer" } },
    });

    await staff().post(`${QUOTES}/${quoteId}/send`).set(INTENT_KEY, freshIntent()).expect(204);
    await thirtyOff();
    const invoiceId = await created(`${QUOTES}/${quoteId}/invoice`, {});

    const invoice = jsonBody<ManualInvoiceDetailView>(
      await staff().get(`/admin/accounting/manual-invoices/${invoiceId}`).expect(200),
    );
    expect(invoice.totalTtcCents).toBe(quote.totalTtcCents);
    expect(invoice.activity).toEqual({ id: "unclassified", name: "À ranger" });
    expect(
      invoice.calculation.lines.map(({ itemReference, unitPriceMillicents }) => [
        itemReference,
        unitPriceMillicents,
      ]),
    ).toEqual([
      [CROISSANT, proposed.unitPriceMillicents],
      [null, 25_000_000],
    ]);
  });
});

/** Décidé par Hugo le 2026-12-29 : une facture libre peut rester hors de nos circuits. */
describe("une facture libre hors circuits", () => {
  const INVOICES = "/admin/accounting/manual-invoices";
  const BTOB = "btob-sales-pf";
  const OUTSIDE = "outside-ledger";

  async function issue(entityId: string, over: object = {}): Promise<ManualInvoiceDetailView> {
    const created = await staff()
      .post(INVOICES)
      .set(INTENT_KEY, freshIntent())
      .send({
        legalEntityId: entityId,
        buyer: { kind: "company", companyId: company },
        deliveredOn: instantToLocal(new Date()).day,
        payment: { choice: "transfer" },
        entries: [
          {
            kind: "line",
            line: {
              label: "Buffet",
              quantityThousandths: PIECE,
              unitPriceMillicents: 10_000_000,
              vatRate: 10,
            },
          },
        ],
        ...over,
      })
      .expect(201);
    return detailOf(jsonBody<{ id: string }>(created).id);
  }

  async function detailOf(id: string): Promise<ManualInvoiceDetailView> {
    return jsonBody<ManualInvoiceDetailView>(await staff().get(`${INVOICES}/${id}`).expect(200));
  }

  const classify = (id: string, activityId: string) =>
    staff().post(`${INVOICES}/${id}/activity`).set(INTENT_KEY, freshIntent()).send({ activityId });

  const creditOf = (id: string) =>
    staff()
      .post(`${INVOICES}/${id}/credit-notes`)
      .set(INTENT_KEY, freshIntent())
      .send({ amountCents: 1_000, reason: "Geste" });

  async function billableEntity(): Promise<string> {
    const entityId = await setUpEntity(staff);
    await addBillingAddress(ctx.prisma, company);
    await ctx.prisma.company.update({
      where: { id: company },
      data: { vatNumber: "FR40303265045" },
    });
    return entityId;
  }

  async function codeTheClient(): Promise<void> {
    await staff()
      .post("/admin/accounting/ledger-accounts")
      .set(INTENT_KEY, freshIntent())
      .send({ accounts: [{ payerCompanyId: company, code: "CCAFETEST" }] });
  }

  it("n'arrête ni ne compose aucun fichier, mais son numéro se lit à l'écran", async () => {
    const entityId = await billableEntity();
    const outside = await issue(entityId, { activityId: OUTSIDE });
    // Le client n'a aucun code comptable : triée, cette pièce arrêterait tout.
    const view = (await ledgerExports(staff())).entities.find(
      (entity) => entity.legalEntityId === entityId,
    );
    expect(view).toMatchObject({
      readyCount: 0,
      blocked: [],
      startChoices: [],
      outsideLedger: [
        {
          number: outside.number,
          kind: "invoice",
          totalHtCents: 10_000,
          totalVatCents: 1_000,
          totalTtcCents: 11_000,
        },
      ],
    });
  });

  it("refuse « au compte », qui encaisserait seul", async () => {
    const entityId = await billableEntity();
    const refused = await staff()
      .post(INVOICES)
      .set(INTENT_KEY, freshIntent())
      .send({
        legalEntityId: entityId,
        activityId: OUTSIDE,
        buyer: { kind: "company", companyId: company },
        deliveredOn: instantToLocal(new Date()).day,
        payment: { choice: "on_account" },
        entries: [
          {
            kind: "line",
            line: {
              label: "Buffet",
              quantityThousandths: PIECE,
              unitPriceMillicents: 1,
              vatRate: 10,
            },
          },
        ],
      })
      .expect(409);
    expect(jsonBody<{ code: string }>(refused).code).toBe(
      "accounting.manual_invoice.outside_ledger_on_account",
    );
  });

  it("change de côté avec ses avoirs, puis plus du tout une fois exportée", async () => {
    const entityId = await billableEntity();
    const { id, number } = await issue(entityId);
    await creditOf(id).expect(201);
    await classify(id, OUTSIDE).expect(204);
    const rows = await ctx.prisma.manualInvoice.findMany();
    expect(rows.map((row) => row.activityId)).toEqual([OUTSIDE, OUTSIDE]);
    await creditOf(id).expect(201);
    await expect(ctx.prisma.manualInvoice.count({ where: { activityId: OUTSIDE } })).resolves.toBe(
      3,
    );

    await classify(id, BTOB).expect(204);
    await codeTheClient();
    expect(await exportedCsv(staff(), entityId)).toContain(number);

    const late = await classify(id, OUTSIDE).expect(409);
    expect(jsonBody<{ code: string }>(late).code).toBe(
      "accounting.manual_invoice.already_exported",
    );
  });
});
