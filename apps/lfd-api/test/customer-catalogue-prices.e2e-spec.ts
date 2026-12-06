/**
 * E2E de **l'export du catalogue au prix du client** (doc
 * `documentation/pricing/mercuriales/exporter-le-catalogue-du-client.md`).
 *
 * Ce que seule la vraie application prouve : la lecture de la page Tarifs
 * (`GET /admin/pricing/companies/:companyId/catalogue-prices`) porte TOUT le
 * rayon que le client lit avec son jeton (`GET /shop/catalogue/mine`), au
 * même prix SKU par SKU — mercuriale et remise générale comprises, pas les
 * seuls prix fermes. Société inconnue → 404 ; sans le droit des tarifs → 403.
 *
 * Les dates sont relatives à maintenant (`daysAgo`) : aucune n'est écrite en dur.
 */
import type { GeneralDiscountPayload, ShopCatalogueView } from "@lfd/contracts";
import type { CustomerCataloguePricesView, RoleGrant } from "@lfd/backoffice-contracts";
import type request from "supertest";

import { CustomerRole } from "../src/platform/database/client/client.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, daysAgo, E2E_STAFF_SUB, jsonBody, type E2eContext } from "./e2e-harness.js";
import { attachTo, createCompany, createUser } from "./factories.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";

/** Le croissant : un article ouvert à tous. */
const OPEN = "VIE-001-1";
const MEMBER = "auth0|catalogue-export";
/** −30 % sur tout le catalogue, sans aucun prix ferme. */
const THIRTY_OFF: GeneralDiscountPayload = { mode: "all_except", baseBp: 3_000, rules: [] };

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
  company = (await createCompany(ctx.prisma, { enseigne: "Maison remisée" })).id;
  const user = await createUser(ctx.prisma, { auth0Sub: MEMBER });
  await attachTo(ctx.prisma, user.id, company, CustomerRole.owner);
  await staff()
    .post(`/admin/pricing/companies/${company}/mercuriale`)
    .set(INTENT_KEY, freshIntent())
    .send({
      label: "Remise générale seule",
      validFrom: daysAgo(30),
      validTo: null,
      lines: [],
      generalDiscount: THIRTY_OFF,
    })
    .expect(201);
});

const staff = (): request.Agent => ctx.asSub(E2E_STAFF_SUB);

async function exported(companyId: string): Promise<CustomerCataloguePricesView> {
  return jsonBody<CustomerCataloguePricesView>(
    await staff().get(`/admin/pricing/companies/${companyId}/catalogue-prices`).expect(200),
  );
}

describe("l'export de la page Tarifs porte tout le catalogue au prix du client", () => {
  it("tout le rayon du client, au même prix SKU par SKU, remise générale comprise", async () => {
    const table = await exported(company);
    const shelf = jsonBody<ShopCatalogueView>(
      await ctx.asSub(MEMBER).get("/shop/catalogue/mine").expect(200),
    );

    expect(table.audience).toBe("pro");
    expect(table.items.length).toBeGreaterThan(1);
    expect(table.items.map((item) => [item.sku, item.unitPriceMillicents]).sort()).toEqual(
      shelf.items.map((item) => [item.sku, item.unitPriceMillicents]).sort(),
    );
    // Aucun prix ferme : c'est la remise générale qui fait le prix, et
    // l'article est exporté quand même, son tarif barré.
    const open = table.items.find((item) => item.sku === OPEN);
    expect(open?.catalogPriceMillicents).not.toBeNull();
    expect(open?.unitPriceMillicents).toBe(Math.round((open?.catalogPriceMillicents ?? 0) * 0.7));
    expect(open?.name).not.toBe("");
    expect(open?.shelfName).not.toBe("");
  });

  it("une société inconnue → 404", async () => {
    await staff().get("/admin/pricing/companies/co_inconnue/catalogue-prices").expect(404);
  });

  it("sans le droit des tarifs → 403, même en commandant", async () => {
    const grants: readonly RoleGrant[] = [
      { resource: "b2b_orders", action: "read" },
      { resource: "b2b_place_order", action: "write" },
    ];
    await staff()
      .post("/admin/staff-roles")
      .send({ key: "saisie-seule", label: "saisie-seule", grants })
      .expect(201);
    await ctx.prisma.staffUser.create({
      data: {
        firstName: "Test",
        lastName: "saisie-seule",
        email: "saisie-seule@lfc.test",
        role: null,
        roleKey: "saisie-seule",
        status: "active",
        auth0Id: "staff-saisie-seule",
      },
    });

    await ctx
      .asSub("staff-saisie-seule")
      .get(`/admin/pricing/companies/${company}/catalogue-prices`)
      .expect(403);
  });
});
