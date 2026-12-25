/**
 * E2E de **l'espace de travail d'un héritier** (plan
 * `documentation/comptes-client/entrer-dans-ses-sites.md`) — le
 * mur tenant, côté résolution de la société.
 *
 * Ce que seul l'e2e prouve : le `Principal` relu en base porte les sites
 * atteints À CÔTÉ des rattachements propres ; sans en-tête, le prix servi ne
 * change pas pour un principal existant ; déclaré, un site atteint est servi,
 * un site frère jamais ; `GET /me` liste les sites « via » leur principal.
 *
 * Le prix observé est la remise d'un point de retrait réservée aux PROS : elle
 * dit si une société active a été servie (remise) ou personne (aucune).
 */
import type { AccountView, CreatedPickupResponse, ShopQuoteView } from "@lfd/contracts";
import { WORKSPACE_HEADER } from "@lfd/contracts";

import { CompanyStatus, CustomerRole } from "../src/platform/database/client/client.js";
import { E2E_STAFF_SUB, jsonBody, type E2eContext } from "./e2e-harness.js";
import { poseSiteDiscount } from "./promotion-fixtures.js";
import { bootCustomerScene, company, customer, member } from "./order-customer-cancel-scene.js";
import { resetScene } from "./order-staff-cancel-scene.js";
import { detach, family, type Person, setStatus } from "./company-standing-scene.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";

let ctx: E2eContext;

beforeAll(async () => {
  ctx = await bootCustomerScene();
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await resetScene();
});

/** Un point de retrait qui remet 10 %, aux PROS seulement. */
async function prosOnlyPoint(): Promise<string> {
  const response = await ctx
    .asSub(E2E_STAFF_SUB)
    .post("/admin/pickup-addresses")
    .set(INTENT_KEY, freshIntent())
    .send({
      label: "Labo",
      ligne1: "5 rue du Four",
      ligne2: "",
      codePostal: "75002",
      ville: "Paris",
      pays: "France",
      isDefault: true,
      discounts: { b2b: null, b2c: null },
    })
    .expect(201);
  const id = jsonBody<CreatedPickupResponse>(response).id;
  // Depuis L12, la remise d'un point se pose en promotions, plus sur sa fiche.
  await poseSiteDiscount(ctx.asSub(E2E_STAFF_SUB), id, { b2b: { mode: "percent", value: 1_000 } });
  return id;
}

/** La remise du devis reconnu, avec ou sans espace de travail déclaré. */
async function discount(who: Person, point: string, declared?: string): Promise<number> {
  const call = ctx.asSub(who.sub).post("/shop/quote/mine");
  const withHeader = declared === undefined ? call : call.set(WORKSPACE_HEADER, declared);
  const view = jsonBody<ShopQuoteView>(
    await withHeader
      .send({
        lines: [{ sku: "VIE-001-1", quantity: 10 }],
        fulfillment: { method: "pickup", pickupAddressId: point },
      })
      .expect(200),
  );
  return view.discountCents;
}

/**
 * Une société déclarée que la personne n'atteint pas est REFUSÉE (403), plus
 * ignorée : `supprimer-un-compte.md`, § 2.3 (2026-11-22).
 */
async function refusedQuote(who: Person, point: string, declared: string): Promise<void> {
  const response = await ctx
    .asSub(who.sub)
    .post("/shop/quote/mine")
    .set(WORKSPACE_HEADER, declared)
    .send({
      lines: [{ sku: "VIE-001-1", quantity: 10 }],
      fulfillment: { method: "pickup", pickupAddressId: point },
    })
    .expect(403);
  expect(JSON.stringify(response.body)).toContain("auth.workspace_unreachable");
}

describe("R4 — la société servie sans en-tête ne change pas", () => {
  it("🔴 le détenteur d'un principal qui atteint deux sites garde son prix pro sans rien déclarer", async () => {
    const f = await family();
    const point = await prosOnlyPoint();
    expect(await discount(f.heir, point)).toBeGreaterThan(0);
  });

  it("deux rattachements propres, sans en-tête : personne n'est servi, sites compris", async () => {
    const f = await family();
    await member(f.heir.id, await company(), { role: CustomerRole.owner });
    const point = await prosOnlyPoint();
    expect(await discount(f.heir, point)).toBe(0);
  });
});

describe("R4 — une société déclarée", () => {
  it("🔴 un site atteint est servi ; un site frère d'une AUTRE famille, jamais", async () => {
    const f = await family();
    const other = await family();
    await member(f.heir.id, await company(), { role: CustomerRole.owner }); // deux espaces
    const point = await prosOnlyPoint();

    expect(await discount(f.heir, point, f.site)).toBeGreaterThan(0);
    await refusedQuote(f.heir, point, other.site);
  });

  it("🔴 un membre de site qui déclare son principal n'y est pas servi", async () => {
    const f = await family();
    await member(f.siteOwner.id, await company(), { role: CustomerRole.owner });
    const point = await prosOnlyPoint();
    await refusedQuote(f.siteOwner, point, f.principal);
  });

  it("🔴 détaché : le site déclaré n'est plus servi à la requête suivante (R6)", async () => {
    const f = await family();
    await member(f.heir.id, await company(), { role: CustomerRole.owner });
    const point = await prosOnlyPoint();
    expect(await discount(f.heir, point, f.site)).toBeGreaterThan(0);
    await detach(f.site);
    await refusedQuote(f.heir, point, f.site);
  });
});

describe("GET /me — les sites atteignables du sélecteur (R5)", () => {
  async function me(who: Person): Promise<AccountView> {
    return jsonBody<AccountView>(await ctx.asSub(who.sub).get("/me").expect(200));
  }

  it("l'héritier voit ses sites « via » son principal, à côté de ses sociétés propres", async () => {
    const f = await family();
    const view = await me(f.heir);
    expect(view.companies.map((c) => c.id)).toEqual([f.principal]);
    expect(view.reachableSites?.map((s) => s.company.id).sort()).toEqual(
      [f.site, f.sibling].sort(),
    );
    expect(view.reachableSites?.every((s) => s.via.companyId === f.principal)).toBe(true);
  });

  it("🔴 chaque site est servi en fiche COMPLÈTE, au rôle effectif admin, pas owner (R2)", async () => {
    const f = await family();
    const view = await me(f.heir);
    const site = view.reachableSites.find((s) => s.company.id === f.site);
    expect(site?.company).toMatchObject({ id: f.site, role: CustomerRole.admin, status: "active" });
    expect(site?.company.primaryContact).toBeDefined();
    expect(site?.company.fulfillmentPreference).toBeDefined();
    // Même forme qu'une société propre : aucune clé en plus ni en moins.
    expect(Object.keys(site?.company ?? {}).sort()).toEqual(
      Object.keys(view.companies[0] ?? {}).sort(),
    );
  });

  it("🔴 la facturation se lit pour le détenteur du principal, pas pour son admin (Q1)", async () => {
    const f = await family();
    const owner = await me(f.heir);
    const admin = await me(f.adminHeir);
    expect(owner.reachableSites.map((s) => s.canReadBilling)).toEqual([true, true]);
    expect(admin.reachableSites.map((s) => s.company.role)).toEqual([
      CustomerRole.admin,
      CustomerRole.admin,
    ]);
    expect(admin.reachableSites.map((s) => s.canReadBilling)).toEqual([false, false]);
  });

  it("🔴 un membre de site ne voit ni son principal ni son frère", async () => {
    const f = await family();
    expect((await me(f.siteOwner)).reachableSites).toEqual([]);
  });

  it("🔴 principal suspendu, site suspendu, site détaché : retirés de la liste", async () => {
    const f = await family();
    await setStatus(f.site, CompanyStatus.suspended);
    await detach(f.sibling);
    expect((await me(f.heir)).reachableSites).toEqual([]);

    const g = await family();
    await setStatus(g.principal, CompanyStatus.suspended);
    expect((await me(g.heir)).reachableSites).toEqual([]);
  });

  it("un site où l'héritier est aussi membre propre n'est listé qu'une fois, parmi les siennes", async () => {
    const f = await family();
    await member(f.heir.id, f.site, { role: CustomerRole.orders });
    const view = await me(f.heir);
    expect(view.companies.map((c) => c.id).sort()).toEqual([f.principal, f.site].sort());
    expect(view.reachableSites?.map((s) => s.company.id)).toEqual([f.sibling]);
  });

  /**
   * Régression : `/me` servait le rôle propre, et la boutique masquait les
   * factures au détenteur du principal ajouté en `orders` à un site.
   */
  it("🔴 ajouté en `orders` à un site, le détenteur ou l'admin du principal y vaut admin et lit les factures", async () => {
    const f = await family();
    for (const heir of [f.heir, f.adminHeir]) {
      await member(heir.id, f.site, { role: CustomerRole.orders });
      const site = (await me(heir)).companies.find((c) => c.id === f.site);
      expect(site).toMatchObject({
        role: CustomerRole.admin,
        canReadBilling: true,
        canManageBank: false,
      });
      await ctx.asSub(heir.sub).get(`/companies/${f.site}/invoices`).expect(200);
    }
  });

  it("🔴 un simple `orders` du site garde son rôle et ne lit pas les factures", async () => {
    const f = await family();
    const buyer = await customer();
    await member(buyer.id, f.site, { role: CustomerRole.orders });
    const [site] = (await me(buyer)).companies;
    expect(site).toMatchObject({
      role: CustomerRole.orders,
      canReadBilling: false,
      canManageBank: false,
    });
    await ctx.asSub(buyer.sub).get(`/companies/${f.site}/invoices`).expect(403);
  });
});

describe("le RIB d'un site atteint — l'héritage n'ouvre aucun geste", () => {
  const RIB = {
    iban: "FR1420041010050500013M02606",
    bic: "CEPAFRPP751",
    holder: "Chalet du Site SAS",
    line1: "12 rue des Alpages",
    line2: "",
    postalCode: "73150",
    city: "Val d'Isère",
    countryCode: "FR",
  };

  /**
   * Régression : le 2026-10-27, l'`admin` a été admis au RIB et au mandat. Le
   * mur des gestes lisait le rôle EFFECTIF, où l'héritier vaut `admin`
   * plafonné : le responsable d'un principal aurait pu poser le compte prélevé
   * de chacun de ses sites.
   */
  it("🔴 le détenteur et l'admin du principal sont refusés (403), rien n'est écrit", async () => {
    const f = await family();
    for (const heir of [f.heir, f.adminHeir]) {
      await ctx.asSub(heir.sub).put(`/companies/${f.site}/bank-account`).send(RIB).expect(403);
    }
    expect(await ctx.prisma.companyBankAccount.count({ where: { companyId: f.site } })).toBe(0);
  });

  it("🔴 le `orders` et le `billing` du principal sont refusés (403), rien n'est écrit", async () => {
    const f = await family();
    for (const role of [CustomerRole.orders, CustomerRole.billing]) {
      const heir = await customer();
      await member(heir.id, f.principal, { role });
      await ctx.asSub(heir.sub).put(`/companies/${f.site}/bank-account`).send(RIB).expect(403);
    }
    expect(await ctx.prisma.companyBankAccount.count({ where: { companyId: f.site } })).toBe(0);
  });

  it("🔴 le détenteur du principal ajouté en `orders` au site reste refusé (403)", async () => {
    const f = await family();
    await member(f.heir.id, f.site, { role: CustomerRole.orders });
    await ctx.asSub(f.heir.sub).put(`/companies/${f.site}/bank-account`).send(RIB).expect(403);
    expect(await ctx.prisma.companyBankAccount.count({ where: { companyId: f.site } })).toBe(0);
  });

  it("l'admin PROPRE du site, lui, pose le RIB", async () => {
    const f = await family();
    await member(f.adminHeir.id, f.site, { role: CustomerRole.admin });
    await ctx.asSub(f.adminHeir.sub).put(`/companies/${f.site}/bank-account`).send(RIB).expect(204);
  });
});

/**
 * Les rôles du principal jouent sur ses sites (Hugo, 2026-11-27) : un `orders`
 * ou un `billing` hérité y vaut son rôle, jamais `admin`. Il ajoute une
 * adresse de livraison comme tout membre ; prendre le défaut d'une autre
 * adresse reste au gestionnaire.
 */
describe("un `orders` ou un `billing` du principal sur les adresses d'un site", () => {
  const ADDRESS = {
    label: "Boutique",
    ligne1: "9 rue de la Roquette",
    ligne2: "",
    codePostal: "75011",
    ville: "Paris",
    pays: "France",
    isDefault: false,
    specs: {
      signatureRequired: false,
      note: "",
      slotList: { mode: "everyday", slots: [] },
      deliveryContact: null,
      gps: null,
    },
  };

  function add(sub: string, site: string, isDefault: boolean) {
    return ctx
      .asSub(sub)
      .post(`/companies/${site}/delivery-addresses`)
      .set(INTENT_KEY, freshIntent())
      .send({ ...ADDRESS, isDefault });
  }

  it.each([CustomerRole.orders, CustomerRole.billing])(
    "%s du principal : ajoute une adresse au site, ne lui prend pas le défaut",
    async (role) => {
      const f = await family();
      const heir = await customer();
      await member(heir.id, f.principal, { role });

      await add(f.siteOwner.sub, f.site, true).expect(201);
      await add(heir.sub, f.site, false).expect(201);
      await add(heir.sub, f.site, true).expect(403);
      expect(await ctx.prisma.address.count({ where: { companyId: f.site } })).toBe(2);
    },
  );
});
