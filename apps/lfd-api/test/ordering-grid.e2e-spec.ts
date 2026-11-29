/**
 * E2E de **« Voir pour un client »** et de l'accord entre la grille « Qui
 * commande » et la passation (plan
 * `documentation/commandes/passation/plan-qui-commande-et-comment.md`, C3 et C6).
 *
 * Ce que seul le vrai SQL prouve : l'exemption lue en base ouvre au client ce
 * que le réglage ferme à sa clientèle, la clientèle d'une société close est
 * celle des particuliers, le mur des droits refuse qui n'a pas la fiche
 * client — et une case que la grille dit fermée, la passation la refuse.
 *
 * Une frontière doublée : la signature du jeton.
 */
import {
  orderingGridOf,
  type ClientOrderingFactsView,
  type OrderingGridInputs,
} from "@lfd/contracts";

import { CompanyStatus, CustomerRole } from "../src/platform/database/client/client.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import {
  bootstrapE2e,
  E2E_STAFF_SUB,
  jsonBody,
  serviceDay,
  type E2eContext,
} from "./e2e-harness.js";
import { attachTo, createCompany, createUser } from "./factories.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";

const READER_SUB = "staff-sans-fiche";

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

const staff = (): ReturnType<E2eContext["asSub"]> => ctx.asSub(E2E_STAFF_SUB);

async function seedPro(
  status: CompanyStatus = CompanyStatus.active,
): Promise<{ readonly companyId: string; readonly buyerId: string }> {
  const buyer = await createUser(ctx.prisma, { auth0Sub: `auth0|${status}` });
  const company = await createCompany(ctx.prisma, { status });
  await attachTo(ctx.prisma, buyer.id, company.id, CustomerRole.owner);
  return { companyId: company.id, buyerId: buyer.id };
}

async function factsOf(companyId: string): Promise<ClientOrderingFactsView> {
  return jsonBody<ClientOrderingFactsView>(
    await staff().get(`/admin/ordering-grid/companies/${companyId}`).expect(200),
  );
}

describe("« Voir pour un client » — une société", () => {
  it("dit la boutique fermée aux pros, puis ouverte à CE client une fois sa société exemptée", async () => {
    const pro = await seedPro();
    await staff().patch("/admin/order-opening").send({ ordersOpenToB2b: false }).expect(204);

    expect((await factsOf(pro.companyId)).client).toMatchObject({
      kind: "company",
      audience: "b2b",
      ordersOpen: false,
      canOrder: false,
    });

    await staff()
      .post("/admin/order-opening/exemptions")
      .send({ kind: "company", companyId: pro.companyId })
      .expect(201);
    const facts = await factsOf(pro.companyId);

    expect(facts.client).toMatchObject({ ordersOpen: false, canOrder: true });
    expect(facts).toMatchObject({ companyStatus: "active", inHouse: false, siteMenu: "none" });
  });

  it("juge une société close à la clientèle des particuliers, comme la passation", async () => {
    const closed = await seedPro(CompanyStatus.terminated);

    const facts = await factsOf(closed.companyId);

    expect(facts.client.audience).toBe("b2c");
    expect(facts.companyStatus).toBe("terminated");
  });

  it("répond 404 pour une société inconnue", async () => {
    await staff().get("/admin/ordering-grid/companies/inconnue").expect(404);
  });

  it("refuse qui n'a pas le droit de la fiche client (403)", async () => {
    const pro = await seedPro();
    await ctx.prisma.staffUser.create({
      data: {
        firstName: "Test",
        lastName: "Sans fiche",
        email: "sans-fiche@lfc.test",
        role: "communication",
        status: "active",
        auth0Id: READER_SUB,
      },
    });

    await ctx.asSub(READER_SUB).get(`/admin/ordering-grid/companies/${pro.companyId}`).expect(403);
  });
});

describe("« Voir pour un client » — un particulier", () => {
  it("rend sa clientèle et son ouverture, sans fait de société", async () => {
    const person = await createUser(ctx.prisma, { auth0Sub: "auth0|particulier" });
    await staff().patch("/admin/order-opening").send({ ordersOpenToB2c: false }).expect(204);

    const facts = jsonBody<ClientOrderingFactsView>(
      await staff().get(`/admin/ordering-grid/particulars/${person.id}`).expect(200),
    );

    expect(facts).toEqual({
      client: {
        kind: "particular",
        audience: "b2c",
        ordersOpen: false,
        canOrder: false,
        firstServiceDay: null,
        publicPayer: false,
      },
      companyStatus: null,
      accountSettlement: null,
      inHouse: false,
      siteMenu: null,
    });
  });

  it("refuse la fiche d'un membre de société : elle passe par la saisie pro", async () => {
    const pro = await seedPro();

    await staff().get(`/admin/ordering-grid/particulars/${pro.buyerId}`).expect(409);
  });
});

/**
 * L'accord avec la passation : la grille assemble une seconde fois ce que la
 * passation décide. Une case dite fermée doit être refusée par le serveur.
 */
describe("la grille et la passation disent la même chose", () => {
  const OPEN_INPUTS: OrderingGridInputs = {
    opening: {
      ordersOpenToB2b: true,
      ordersOpenToB2c: true,
      firstServiceDayB2b: null,
      firstServiceDayB2c: null,
    },
    delivery: { openToB2b: false, openToB2c: true },
    sameDay: { sameDayPublicAllowed: false, sameDayProAllowed: false, sameDayProOnline: false },
    points: [],
    pointId: null,
    today: serviceDay(),
  };

  it("livraison fermée aux pros : la grille ferme la saisie du commercial, et la passation la refuse", async () => {
    const pro = await seedPro();
    await staff()
      .post("/admin/delivery-zones")
      .set(INTENT_KEY, freshIntent())
      .send({
        label: "Val d'Isère",
        postalPrefixes: ["73150"],
        fee: { mode: "amount", cents: 2_000 },
      })
      .expect(201);
    await staff().patch("/admin/delivery-availability").send({ openToB2b: false }).expect(204);

    const grid = orderingGridOf({
      ...OPEN_INPUTS,
      client: (await factsOf(pro.companyId)).client,
    });
    expect(grid.scheduled_delivery.pro_commercial.state).toBe("closed");

    const refused = await staff()
      .post("/admin/orders")
      .set(INTENT_KEY, freshIntent())
      .send({
        companyId: pro.companyId,
        buyerUserId: pro.buyerId,
        settlement: "link",
        requestedDeliveryDate: serviceDay(),
        fulfillmentMethod: "delivery",
        requestedWindow: { start: null, end: "10:00" },
        pickupAddressId: null,
        deliveryAddress: {
          label: "",
          ligne1: "12 rue du Test",
          ligne2: "",
          codePostal: "73150",
          ville: "Val d'Isère",
          pays: "France",
        },
        note: "",
        lines: [{ sku: "VIE-001-1", quantity: 10 }],
      })
      .expect(409);

    expect(jsonBody<{ code: string }>(refused).code).toBe("orders.delivery.closed_for_audience");
  });
});
