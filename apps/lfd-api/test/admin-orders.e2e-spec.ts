import { randomUUID } from "node:crypto";
/**
 * E2E de la **lecture staff des commandes** (`GET /admin/orders`, `/:id`).
 *
 * Ce que seul le vrai SQL prouve : qu'un commercial voit les commandes **des
 * deux natures** — celles d'une entreprise et celles « zéro friction » qui n'en
 * ont pas — alors qu'il n'est ni le client ni membre d'aucune société ; que le
 * **nom du client** est bien résolu par jointure (raison sociale, ou personne) ;
 * et que les filtres et le plafond mordent sur la requête, pas après coup.
 *
 * Deux frontières doublées : la signature du jeton **staff** (tenant Auth0
 * distant) et la passerelle Stripe. Le reste — guard, bus, domaine, SQL — est réel.
 */
import type {
  AdminOrderView,
  AdminOrdersPage,
  CustomerOrderView,
  OrderView,
  PlacedOrderResponse,
} from "@lfd/contracts";

import { AdminTokenVerifier } from "../src/platform/auth/admin-token.verifier.js";
import { CompanyStatus, CustomerRole } from "../src/platform/database/client/client.js";
import { CardProviders } from "../src/payment/card/domain/ports/card-providers.js";
import { SchemaOpsCounter } from "../src/platform/database/schema-ops.counter.js";
import { SystemClock } from "../src/platform/time/system-clock.js";
import { bootstrapE2e, jsonBody, serviceDay, type E2eContext } from "./e2e-harness.js";
import { attachTo, createCompany, createUser } from "./factories.js";
import { cardGatewayDouble } from "./order-factory.js";

/**
 * Le jour de **service** d'une commande de test. Obligatoire depuis que
 * `orderContentShape` l'exige : une commande sans jour de retrait/livraison
 * n'entrerait dans aucune journée de production.
 *
 * **Relatif**, et plus une date en dur : depuis que l'heure limite est opposée à
 * la passation (2026-09-04), un jour de service est comparé à l'horloge.
 */
const SERVICE_DAY = serviceDay();

/** L'id du point semé par le test courant (cf. `orders.e2e-spec`). */
let pickupId = "pickup_absent";

/**
 * L'acheminement minimal d'une commande valide : un jour de service et un point
 * de retrait explicite. Les payloads s'appuyaient sur les défauts du schéma —
 * ils n'en ont plus.
 */
const pickupContent = (): Record<string, unknown> => ({
  idempotencyKey: randomUUID(),
  salesTerms: null,
  fulfillmentMethod: "pickup",
  // Pas de commande sans créneau (2026-10-14).
  requestedWindow: { start: "07:00", end: "08:00" },
  pickupAddressId: pickupId,
  requestedDeliveryDate: SERVICE_DAY,
});

const MEMBER = "auth0|member";
const SOLO = "auth0|solo";
const SITE_MEMBER = "auth0|site-member";

const stubAdminVerifier = {
  verify: (): Promise<{ subject: string; scopes: string[] }> =>
    Promise.resolve({ subject: "staff-e2e", scopes: [] }),
};

/**
 * Passerelle de paiement doublée. L'identifiant d'intention **change à chaque
 * appel** : la colonne `stripe_payment_intent_id` est `@unique`, donc un double
 * qui rendrait toujours la même valeur ferait échouer la deuxième commande — ce
 * qui n'apprendrait rien sur le produit, seulement sur le double.
 */
const fakeGateway = cardGatewayDouble("pi_e2e");

let ctx: E2eContext;

/** Les modèles lus, dans l'ordre : de quoi compter ce qu'une route relit. */
class ModelTrace extends SchemaOpsCounter {
  readonly models: string[] = [];

  override record(model: string | undefined): void {
    this.models.push(model ?? "(sans modèle)");
    super.record(model);
  }
}

let trace: ModelTrace;

beforeAll(async () => {
  trace = new ModelTrace(new SystemClock());
  ctx = await bootstrapE2e({
    overrides: [
      { token: AdminTokenVerifier, value: stubAdminVerifier },
      { token: CardProviders, value: fakeGateway },
      { token: SchemaOpsCounter, value: trace },
    ],
  });
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await ctx.reset();
});

function staff(): ReturnType<E2eContext["asSub"]> {
  return ctx.asSub("staff-e2e");
}

/**
 * Le point de retrait — sans lui, tout `pickup` part en 409. Il rend son id :
 * le contrat exige un point **explicite**, une commande ne le déduit plus.
 */
async function seedPickup(): Promise<string> {
  const point = await ctx.prisma.site.create({
    data: {
      label: "Labo",
      ligne1: "1 rue du Four",
      codePostal: "73150",
      ville: "Val d'Isère",
      pays: "France",
      isDefault: true,
    },
    select: { id: true },
  });
  pickupId = point.id;
  return point.id;
}

/** Une commande d'entreprise + une commande personnelle, par deux clients distincts. */
async function seedTwoOrders(): Promise<{ companyId: string }> {
  await seedPickup();
  const company = await createCompany(ctx.prisma, {
    raisonSociale: "Café des Halles SAS",
    status: CompanyStatus.active,
  });
  const member = await createUser(ctx.prisma, { auth0Sub: MEMBER });
  await attachTo(ctx.prisma, member.id, company.id, CustomerRole.owner);
  await createUser(ctx.prisma, {
    auth0Sub: SOLO,
    email: "solo@exemple.fr",
    firstName: "Léa",
    lastName: "Martin",
  });

  await ctx
    .asSub(MEMBER)
    .post("/orders")
    .send({ ...pickupContent(), companyId: company.id, lines: [{ sku: "VIE-001-1", quantity: 2 }] })
    .expect(201);
  await ctx
    .asSub(SOLO)
    .post("/orders")
    .send({ ...pickupContent(), lines: [{ sku: "VIE-002-1", quantity: 3 }] })
    .expect(201);

  return { companyId: company.id };
}

describe("GET /admin/orders", () => {
  it("rend les commandes des DEUX natures — le staff n'est membre de rien", async () => {
    await seedTwoOrders();

    const rows = jsonBody<AdminOrdersPage>(await staff().get("/admin/orders").expect(200)).rows;

    expect(rows).toHaveLength(2);
  });

  it("nomme le client : raison sociale, ou la personne quand il n'y a pas d'entreprise", async () => {
    await seedTwoOrders();

    const rows = jsonBody<AdminOrdersPage>(await staff().get("/admin/orders").expect(200)).rows;

    expect([...rows].map((row) => row.customerLabel).sort()).toEqual([
      "Café des Halles SAS",
      "Léa Martin",
    ]);
  });

  it("filtre sur une entreprise, laissant les commandes personnelles dehors", async () => {
    const { companyId } = await seedTwoOrders();

    const rows = jsonBody<AdminOrdersPage>(
      await staff().get(`/admin/orders?companyId=${companyId}`).expect(200),
    ).rows;

    expect(rows.map((row) => row.companyId)).toEqual([companyId]);
  });

  it("ajoute les commandes des sous-comptes avec `withSubAccounts`, nommés par leur enseigne", async () => {
    const { companyId } = await seedTwoOrders();
    const site = await createCompany(ctx.prisma, {
      raisonSociale: "Café des Halles SAS",
      enseigne: "Halles — Terrasse",
      status: CompanyStatus.active,
    });
    await ctx.prisma.company.update({
      where: { id: site.id },
      data: { parentCompanyId: companyId },
    });
    const siteMember = await createUser(ctx.prisma, { auth0Sub: SITE_MEMBER });
    await attachTo(ctx.prisma, siteMember.id, site.id, CustomerRole.owner);
    await ctx
      .asSub(SITE_MEMBER)
      .post("/orders")
      .send({ ...pickupContent(), companyId: site.id, lines: [{ sku: "VIE-001-1", quantity: 1 }] })
      .expect(201);

    const alone = jsonBody<AdminOrdersPage>(
      await staff().get(`/admin/orders?companyId=${companyId}`).expect(200),
    ).rows;
    const grouped = jsonBody<AdminOrdersPage>(
      await staff().get(`/admin/orders?companyId=${companyId}&withSubAccounts=true`).expect(200),
    ).rows;
    const ofSite = jsonBody<AdminOrdersPage>(
      await staff().get(`/admin/orders?companyId=${site.id}&withSubAccounts=true`).expect(200),
    ).rows;

    expect(alone.map((row) => row.companyId)).toEqual([companyId]);
    expect([...grouped].map((row) => [row.companyId, row.companyDisplayName]).sort()).toEqual(
      [
        [companyId, "Café des Halles SAS"],
        [site.id, "Halles — Terrasse"],
      ].sort(),
    );
    // un site n'a pas de sous-comptes : il ne voit que les siennes
    expect(ofSite.map((row) => row.companyId)).toEqual([site.id]);
  });

  it("filtre sur un état d'avancement", async () => {
    await seedTwoOrders();

    const placed = jsonBody<AdminOrdersPage>(
      await staff().get("/admin/orders?status=placed").expect(200),
    ).rows;
    const fulfilled = jsonBody<AdminOrdersPage>(
      await staff().get("/admin/orders?status=fulfilled").expect(200),
    ).rows;

    expect([placed.length, fulfilled.length]).toEqual([2, 0]);
  });

  it("respecte le plafond demandé", async () => {
    await seedTwoOrders();

    const rows = jsonBody<AdminOrdersPage>(
      await staff().get("/admin/orders?limit=1").expect(200),
    ).rows;

    expect(rows).toHaveLength(1);
  });

  it("refuse un plafond hors bornes plutôt que de le corriger en silence", async () => {
    await staff().get("/admin/orders?limit=5000").expect(400);
  });

  // La porte staff (401 sans jeton valide) est couverte par le test unitaire du
  // guard ; ici le bypass de dev est actif, donc l'endpoint ne peut pas la jouer.
});

describe("GET /admin/orders/:id", () => {
  it("ouvre une commande d'entreprise sans en être membre", async () => {
    await seedPickup();
    const company = await createCompany(ctx.prisma, { status: CompanyStatus.active });
    const member = await createUser(ctx.prisma, { auth0Sub: MEMBER });
    await attachTo(ctx.prisma, member.id, company.id, CustomerRole.owner);
    const placed = jsonBody<PlacedOrderResponse>(
      await ctx
        .asSub(MEMBER)
        .post("/orders")
        .send({
          ...pickupContent(),
          companyId: company.id,
          lines: [{ sku: "VIE-001-1", quantity: 2 }],
        })
        .expect(201),
    );

    const order = jsonBody<OrderView>(await staff().get(`/admin/orders/${placed.id}`).expect(200));

    expect(order.orderNumber).toBe(placed.orderNumber);
  });

  /**
   * Régression : les rubriques de la fiche demandaient chacune l'argent carte
   * de la commande, et la même lecture partait cinq fois par ouverture.
   */
  it("lit l'argent carte de la commande une seule fois par ouverture", async () => {
    await seedPickup();
    const company = await createCompany(ctx.prisma, { status: CompanyStatus.active });
    const member = await createUser(ctx.prisma, { auth0Sub: MEMBER });
    await attachTo(ctx.prisma, member.id, company.id, CustomerRole.owner);
    const placed = jsonBody<PlacedOrderResponse>(
      await ctx
        .asSub(MEMBER)
        .post("/orders")
        .send({
          ...pickupContent(),
          companyId: company.id,
          lines: [{ sku: "VIE-001-1", quantity: 2 }],
        })
        .expect(201),
    );
    await ctx.drain();

    const from = trace.models.length;
    await staff().get(`/admin/orders/${placed.id}`).expect(200);
    const read = trace.models.slice(from);

    expect(read.filter((model) => model === "CardPayment")).toHaveLength(1);
    expect(read.filter((model) => model === "CardRefundRequest")).toHaveLength(1);
  });

  /** Une commande pro, passée par un membre dont on connaît le téléphone. */
  async function seedProOrder(): Promise<{ orderId: string; companyId: string }> {
    await seedPickup();
    const company = await createCompany(ctx.prisma, {
      raisonSociale: "Café des Halles SAS",
      enseigne: "Les Halles",
      status: CompanyStatus.active,
    });
    const member = await createUser(ctx.prisma, {
      auth0Sub: MEMBER,
      email: "chef@halles.fr",
      firstName: "Paul",
      lastName: "Durand",
      phone: "0611223344",
    });
    await attachTo(ctx.prisma, member.id, company.id, CustomerRole.owner);
    const placed = jsonBody<PlacedOrderResponse>(
      await ctx
        .asSub(MEMBER)
        .post("/orders")
        .send({
          ...pickupContent(),
          companyId: company.id,
          lines: [{ sku: "VIE-001-1", quantity: 2 }],
        })
        .expect(201),
    );
    return { orderId: placed.id, companyId: company.id };
  }

  it("dit qui l'a passée : clientèle, personne joignable et société", async () => {
    const { orderId, companyId } = await seedProOrder();

    const order = jsonBody<AdminOrderView>(
      await staff().get(`/admin/orders/${orderId}`).expect(200),
    );

    expect(order.clientele).toBe("pro");
    const member = await ctx.prisma.user.findFirstOrThrow({
      where: { email: "chef@halles.fr" },
      select: { id: true },
    });
    expect(order.placedBy).toEqual({
      customer: {
        userId: member.id,
        firstName: "Paul",
        lastName: "Durand",
        email: "chef@halles.fr",
        phone: "0611223344",
      },
      company: { id: companyId, raisonSociale: "Café des Halles SAS", enseigne: "Les Halles" },
      staffName: null,
    });
  });

  it("rend un particulier sans société, et un téléphone vide comme absent", async () => {
    await seedPickup();
    await createUser(ctx.prisma, {
      auth0Sub: SOLO,
      email: "solo@exemple.fr",
      firstName: "Léa",
      lastName: "Martin",
    });
    const placed = jsonBody<PlacedOrderResponse>(
      await ctx
        .asSub(SOLO)
        .post("/orders")
        .send({ ...pickupContent(), lines: [{ sku: "VIE-002-1", quantity: 1 }] })
        .expect(201),
    );

    const order = jsonBody<AdminOrderView>(
      await staff().get(`/admin/orders/${placed.id}`).expect(200),
    );

    expect(order.placedBy.company).toBeNull();
    expect(order.placedBy.customer).toMatchObject({ email: "solo@exemple.fr", phone: null });
  });

  /**
   * La vue staff porte l'e-mail et le téléphone du client ; aucune route client
   * qui sert la commande ne doit les transporter — ni le détail, ni la liste de
   * la société.
   */
  it("ne laisse sortir ni l'auteur ni sa clientèle par les routes client", async () => {
    const { orderId, companyId } = await seedProOrder();

    const detail = await ctx.asSub(MEMBER).get(`/orders/${orderId}`).expect(200);
    const list = await ctx.asSub(MEMBER).get(`/companies/${companyId}/orders`).expect(200);

    for (const response of [detail, list]) {
      expect(response.text).not.toContain("0611223344");
      expect(response.text).not.toContain("chef@halles.fr");
      expect(response.text).not.toContain('"placedBy"');
      expect(response.text).not.toContain('"clientele"');
    }
  });

  it("rend 404 sur une commande inexistante", async () => {
    await staff().get("/admin/orders/ord_inconnue").expect(404);
  });

  /**
   * 🔴 **Régression R27 (2026-09-09) : la trace du prix partait au CLIENT.**
   *
   * `GET /orders/:id` servait `OrderView` sans rétrécissement, donc
   * `floorDecision` — le plancher, c'est-à-dire la marge — et l'identifiant de
   * chaque règle, alors que `POST /orders/quote` était rétrécie exactement pour
   * ça depuis le matin même.
   *
   * Ce cas tient les DEUX moitiés sur la MÊME commande, et c'est le seul niveau
   * qui le peut : le comptoir garde tout (l'écran d'explication de la trace se
   * bâtira dessus), le client n'a que ce qui explique sa facture. Deux tests
   * séparés laisseraient passer un rétrécissement qui aurait aussi appauvri le
   * staff.
   */
  it("sert la trace entière au comptoir, et amputée au client", async () => {
    await seedPickup();
    const company = await createCompany(ctx.prisma, { status: CompanyStatus.active });
    const member = await createUser(ctx.prisma, { auth0Sub: MEMBER });
    await attachTo(ctx.prisma, member.id, company.id, CustomerRole.owner);
    const placed = jsonBody<PlacedOrderResponse>(
      await ctx
        .asSub(MEMBER)
        .post("/orders")
        .send({
          ...pickupContent(),
          companyId: company.id,
          lines: [{ sku: "VIE-001-1", quantity: 2 }],
        })
        .expect(201),
    );

    const staffLine = jsonBody<OrderView>(
      await staff().get(`/admin/orders/${placed.id}`).expect(200),
    ).lines[0];
    const clientLine = jsonBody<CustomerOrderView>(
      await ctx.asSub(MEMBER).get(`/orders/${placed.id}`).expect(200),
    ).lines[0];

    // Le comptoir : tout ce dont un écran d'explication aura besoin — y compris
    // `rejected`, les règles regardées et non appliquées (R25).
    expect(Object.keys(staffLine?.pricing ?? {}).sort()).toEqual([
      "basePriceMillicents",
      "clampedToZero",
      "commitment",
      "floorDecision",
      "floored",
      "gesture",
      "rejected",
      "steps",
    ]);
    // Le client : de quoi comprendre sa facture, et rien sur la façon dont on la
    // borne. Un jeu de clés exact, jamais une liste d'absences — un champ ajouté
    // demain à la vue staff passerait entre les mailles de la seconde.
    expect(Object.keys(clientLine?.pricing ?? {}).sort()).toEqual([
      "basePriceMillicents",
      "floored",
      "steps",
    ]);
    // Et le prix, lui, est le même des deux côtés : rétrécir n'a pas changé la
    // facture.
    expect(clientLine?.unitPriceMillicents).toBe(staffLine?.unitPriceMillicents);
  });
});
