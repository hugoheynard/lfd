import { randomUUID } from "node:crypto";
/**
 * E2E de la **liste staff paginée** (`GET /admin/orders`, plan
 * `documentation/commandes/back-office/page-commandes.md`, lot C1).
 *
 * Ce que seul le vrai SQL prouve : que le curseur ne saute ni ne répète une
 * ligne quand une commande s'insère entre deux pages ou que deux commandes
 * tombent à la même milliseconde ; que chaque filtre mord dans la requête ;
 * qu'un particulier se trouve par son nom ; et que la route reste fermée sans
 * `b2b_orders:read`.
 */
import {
  addDays,
  instantToLocal,
  type AdminOrderRow,
  type AdminOrdersPage,
  type BillingAddressPayload,
} from "@lfd/contracts";
import { type RoleGrant } from "@lfd/backoffice-contracts";
import type request from "supertest";

import { CompanyStatus, CustomerRole } from "../src/platform/database/client/client.js";
import { CardProviders } from "../src/payment/card/domain/ports/card-providers.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import {
  bootstrapE2e,
  daysAgo,
  E2E_STAFF_SUB,
  jsonBody,
  serviceDay,
  type E2eContext,
} from "./e2e-harness.js";
import { attachTo, createCompany, createUser } from "./factories.js";
import { cardGatewayDouble } from "./order-factory.js";

const SERVICE_DAY = serviceDay();
const MEMBER = "auth0|member";
const SOLO = "auth0|solo";

const COURIER_ADDR: BillingAddressPayload = {
  label: "",
  ligne1: "12 rue du Test",
  ligne2: "",
  codePostal: "73150",
  ville: "Val d'Isère",
  pays: "France",
};

/** Un identifiant d'intention par appel : la colonne est `@unique`. */
const fakeGateway = cardGatewayDouble("pi_list");

let ctx: E2eContext;
let pickupId = "pickup_absent";

beforeAll(async () => {
  ctx = await bootstrapE2e({
    overrides: [ADMIN_VERIFIER_OVERRIDE, { token: CardProviders, value: fakeGateway }],
  });
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await ctx.reset();
});

async function list(query: string): Promise<AdminOrdersPage> {
  return jsonBody<AdminOrdersPage>(
    await ctx.asSub(E2E_STAFF_SUB).get(`/admin/orders${query}`).expect(200),
  );
}

const numbersOf = (rows: readonly AdminOrderRow[]): string[] =>
  rows.map((row) => row.orderNumber).sort();

/** Le point de retrait et la zone : sans eux, les commandes partent en 409. */
async function seedPlaces(): Promise<void> {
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
  await ctx.prisma.deliveryZone.create({
    data: { postalPrefixes: ["73150"], label: "Val d'Isère", feeMode: "amount", feeValue: 2000 },
  });
}

async function place(sub: string, body: Record<string, unknown>): Promise<string> {
  const response = await ctx
    .asSub(sub)
    .post("/orders")
    .send({
      idempotencyKey: randomUUID(),
      salesTerms: null,
      requestedDeliveryDate: SERVICE_DAY,
      lines: [{ sku: "VIE-001-1", quantity: 1 }],
      ...body,
    })
    .expect(201);
  return jsonBody<{ orderNumber: string }>(response).orderNumber;
}

const pickup = (companyId: string | null) => ({
  companyId,
  fulfillmentMethod: "pickup",
  // Pas de commande sans créneau (2026-10-14).
  requestedWindow: { start: "07:00", end: "08:00" },
  pickupAddressId: pickupId,
});

/**
 * Une commande pro en retrait, une commande d'une particulière (Léa Martin) en
 * retrait, une autre en livraison.
 */
async function seedScene(): Promise<{ pro: string; publicPickup: string; delivery: string }> {
  await seedPlaces();
  const company = await createCompany(ctx.prisma, {
    raisonSociale: "Café des Halles SAS",
    enseigne: "Le Comptoir",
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
  const pro = await place(MEMBER, pickup(company.id));
  const publicPickup = await place(SOLO, pickup(null));
  // Réglée avant la suivante : sans quoi la seconde commande carte de Léa la
  // remplace (annulée, `failed`), et une tentative abandonnée quitte la liste.
  await ctx.prisma.order.update({
    where: { orderNumber: publicPickup },
    data: { paymentStatus: "paid" },
  });
  const delivery = await place(SOLO, {
    companyId: null,
    fulfillmentMethod: "delivery",
    requestedWindow: { start: null, end: "10:00" },
    deliveryAddress: COURIER_ADDR,
  });
  return { pro, publicPickup, delivery };
}

describe("GET /admin/orders — pagination", () => {
  it("rend chaque commande une fois, même si une commande s'insère entre deux pages", async () => {
    const scene = await seedScene();

    const first = await list("?limit=2");
    const late = await place(SOLO, pickup(null));
    const second = await list(`?limit=2&cursor=${first.nextCursor ?? ""}`);

    expect(first.nextCursor).not.toBeNull();
    expect(second.nextCursor).toBeNull();
    expect(numbersOf([...first.rows, ...second.rows])).toEqual(
      [scene.pro, scene.publicPickup, scene.delivery].sort(),
    );
    // la retardataire attend en tête de la prochaine première page
    expect((await list("?limit=1")).rows[0]?.orderNumber).toBe(late);
  });

  it("départage deux commandes passées à la même milliseconde par leur identifiant", async () => {
    const scene = await seedScene();
    // Le tri à égalité se joue sur l'id : on fige le même instant sur les trois.
    await ctx.prisma.order.updateMany({ data: { createdAt: new Date(daysAgo(1)) } });

    const pages: AdminOrderRow[] = [];
    let cursor: string | null = "";
    while (cursor !== null) {
      const page = await list(`?limit=1${cursor === "" ? "" : `&cursor=${cursor}`}`);
      pages.push(...page.rows);
      cursor = page.nextCursor;
    }

    expect(numbersOf(pages)).toEqual([scene.pro, scene.publicPickup, scene.delivery].sort());
  });

  it("refuse un curseur bricolé en 400", async () => {
    await ctx.asSub(E2E_STAFF_SUB).get("/admin/orders?cursor=bricole").expect(400);
  });
});

describe("GET /admin/orders — pages numérotées", () => {
  it("feuillette par numéro, et le total compte toute la liste", async () => {
    const scene = await seedScene();

    const first = await list("?limit=2&page=1");
    const second = await list("?limit=2&page=2");
    const beyond = await list("?limit=2&page=3");

    expect([first.total, second.total, beyond.total]).toEqual([3, 3, 3]);
    expect(first.rows).toHaveLength(2);
    expect(numbersOf([...first.rows, ...second.rows])).toEqual(
      [scene.pro, scene.publicPickup, scene.delivery].sort(),
    );
    expect(beyond.rows).toEqual([]);
  });

  it("ne compte que ce que les filtres laissent passer", async () => {
    const scene = await seedScene();

    const solo = await list("?q=martin&limit=1&page=2");

    expect(solo.total).toBe(2);
    expect(solo.rows).toHaveLength(1);
    expect([scene.publicPickup, scene.delivery]).toContain(solo.rows[0]?.orderNumber);
    expect((await list("?clientele=pro&method=pickup&page=1")).total).toBe(1);
  });

  it("le total ignore le curseur : c'est celui de la liste", async () => {
    await seedScene();

    const first = await list("?limit=1");
    const next = await list(`?limit=1&cursor=${first.nextCursor ?? ""}`);

    expect([first.total, next.total]).toEqual([3, 3]);
  });

  it("refuse en 400 une page posée avec un curseur", async () => {
    await seedScene();
    const first = await list("?limit=1");
    await ctx
      .asSub(E2E_STAFF_SUB)
      .get(`/admin/orders?page=2&cursor=${first.nextCursor ?? ""}`)
      .expect(400);
  });
});

describe("GET /admin/orders — tri", () => {
  const ordered = (rows: readonly AdminOrderRow[]): string[] => rows.map((row) => row.orderNumber);

  it("par client : le nom affiché, à la française, puis la plus récente du client", async () => {
    const scene = await seedScene();

    const asc = await list("?sort=customer_asc&page=1");
    const desc = await list("?sort=customer_desc&limit=1&page=1");

    // « Le Comptoir » (l'enseigne, pas « Café des Halles SAS ») avant « Léa Martin ».
    expect(ordered(asc.rows)).toEqual([scene.pro, scene.delivery, scene.publicPickup]);
    expect(asc.total).toBe(3);
    expect(ordered(desc.rows)).toEqual([scene.delivery]);
    expect(desc.total).toBe(3);
  });

  it("par jour de retrait ou de livraison, dans les deux sens", async () => {
    const scene = await seedScene();
    await ctx.prisma.order.update({
      where: { orderNumber: scene.pro },
      data: { requestedDeliveryDate: new Date(`${addDays(SERVICE_DAY, 1)}T00:00:00.000Z`) },
    });

    expect(ordered((await list("?sort=fulfillment_desc&page=1")).rows)[0]).toBe(scene.pro);
    expect(ordered((await list("?sort=fulfillment_asc&page=1")).rows).at(-1)).toBe(scene.pro);
  });

  it("par date de passation, la plus ancienne d'abord", async () => {
    const scene = await seedScene();

    expect(ordered((await list("?sort=placed_asc&page=1")).rows)).toEqual([
      scene.pro,
      scene.publicPickup,
      scene.delivery,
    ]);
  });

  it("refuse en 400 un tri posé avec un curseur, et un tri inconnu", async () => {
    await seedScene();
    const first = await list("?limit=1");
    await ctx
      .asSub(E2E_STAFF_SUB)
      .get(`/admin/orders?sort=customer_asc&cursor=${first.nextCursor ?? ""}`)
      .expect(400);
    await ctx.asSub(E2E_STAFF_SUB).get("/admin/orders?sort=montant").expect(400);
  });
});

describe("GET /admin/orders — recherche tolérante", () => {
  it("trouve un client sans ses accents, et à une faute près, dans chaque tri", async () => {
    const scene = await seedScene();
    const lea = [scene.publicPickup, scene.delivery].sort();

    expect(numbersOf((await list("?q=lea")).rows)).toEqual(lea);
    expect(numbersOf((await list("?q=cafe")).rows)).toEqual([scene.pro]);
    expect(numbersOf((await list("?q=lea%20matrin")).rows)).toEqual(lea);
    expect(numbersOf((await list("?q=comptior&sort=customer_asc&page=1")).rows)).toEqual([
      scene.pro,
    ]);
    expect(await list("?q=matrin&limit=1&page=2")).toMatchObject({ total: 2 });
    expect((await list("?q=dupuis")).total).toBe(0);
  });

  it("une faute ne contourne pas les autres filtres", async () => {
    await seedScene();
    expect((await list("?q=matrin&clientele=pro")).total).toBe(0);
  });

  it("n'approche jamais un numéro de commande", async () => {
    const scene = await seedScene();
    const digits = /\d+$/u.exec(scene.pro)?.[0] ?? "";
    expect((await list(`?q=${scene.pro}`)).total).toBe(1);
    expect((await list(`?q=${scene.pro.replace(digits, `${digits}7`)}`)).total).toBe(0);
  });
});

describe("GET /admin/orders — filtres", () => {
  it("filtre par clientèle, et l'historique sans clientèle ne répond à aucune", async () => {
    const scene = await seedScene();
    // Une commande d'avant la distinction : la colonne est nulle pour toujours.
    await ctx.prisma.order.update({
      where: { orderNumber: scene.delivery },
      data: { clientele: null },
    });

    expect(numbersOf((await list("?clientele=pro")).rows)).toEqual([scene.pro]);
    expect(numbersOf((await list("?clientele=public")).rows)).toEqual([scene.publicPickup]);
    expect((await list("")).rows.find((row) => row.orderNumber === scene.delivery)).toMatchObject({
      clientele: null,
      // Une livraison n'a pas de site de retrait.
      siteId: null,
    });
  });

  it("filtre par mode, et porte le jour de retrait sur la ligne", async () => {
    const scene = await seedScene();

    const delivered = await list("?method=delivery");

    expect(numbersOf(delivered.rows)).toEqual([scene.delivery]);
    expect(delivered.rows[0]).toMatchObject({ fulfillmentDay: SERVICE_DAY });
    expect((await list("?method=pickup")).rows).toHaveLength(2);
  });

  it("filtre par jour de passation, à l'heure de Paris", async () => {
    await seedScene();
    const today = instantToLocal(new Date(daysAgo(0))).day;
    const yesterday = addDays(today, -1);

    expect((await list(`?placedFrom=${today}&placedTo=${today}`)).rows).toHaveLength(3);
    expect((await list(`?placedTo=${yesterday}`)).rows).toHaveLength(0);
  });

  it("filtre par jour de retrait ou de livraison", async () => {
    await seedScene();

    expect(
      (await list(`?fulfillmentFrom=${SERVICE_DAY}&fulfillmentTo=${SERVICE_DAY}`)).rows,
    ).toHaveLength(3);
    expect((await list(`?fulfillmentTo=${addDays(SERVICE_DAY, -1)}`)).rows).toHaveLength(0);
  });

  /**
   * Le règlement est lu sur une ligne qui ne bouge pas : la commande PRO. La
   * deuxième commande de la particulière (une nouvelle commande carte) remplace
   * en ASYNCHRONE sa première commande, restée impayée (`ReplaceUnsettledShopOrders`
   * l'annule, et son règlement passe à `failed`). Compter les lignes « pending »
   * sur deux appels successifs comparait donc deux états différents.
   */
  it("filtre par état et par règlement", async () => {
    const scene = await seedScene();
    const pro = (await list("?clientele=pro")).rows[0];
    const paymentStatus = pro?.paymentStatus ?? "paid";

    const byPayment = (await list(`?paymentStatus=${paymentStatus}`)).rows;

    expect(byPayment.map((row) => row.orderNumber)).toContain(scene.pro);
    expect(byPayment.every((row) => row.paymentStatus === paymentStatus)).toBe(true);
    expect((await list("?status=fulfilled")).rows).toHaveLength(0);
  });

  it("filtre par total TTC exact, au centime", async () => {
    const scene = await seedScene();
    const pro = (await list("?clientele=pro")).rows[0];
    const total = pro?.totalCents ?? 0;

    const same = (await list(`?totalCents=${String(total)}`)).rows;
    expect(same.map((row) => row.orderNumber)).toContain(scene.pro);
    expect(same.every((row) => row.totalCents === total)).toBe(true);
    expect((await list("?totalCents=1")).rows).toEqual([]);
  });

  it("trouve un particulier par son nom, sans égard à la casse ni à l'ordre des mots", async () => {
    const scene = await seedScene();

    expect(numbersOf((await list("?q=MARTIN%20l%C3%A9a")).rows)).toEqual(
      [scene.publicPickup, scene.delivery].sort(),
    );
  });

  it("trouve par raison sociale, par enseigne et par référence", async () => {
    const scene = await seedScene();

    expect(numbersOf((await list("?q=halles")).rows)).toEqual([scene.pro]);
    expect(numbersOf((await list("?q=comptoir")).rows)).toEqual([scene.pro]);
    expect(numbersOf((await list(`?q=${scene.delivery.toLowerCase()}`)).rows)).toEqual([
      scene.delivery,
    ]);
  });
});

describe("GET /admin/orders — les tentatives abandonnées se consultent à part", () => {
  /**
   * Les états sont posés en base : chacun est celui qu'écrit son chemin (abandon,
   * remboursement C4, annulation au compte, refus pro avant la clôture), et
   * c'est la LISTE qu'on éprouve ici, pas ces chemins.
   */
  async function seedSettlements(): Promise<{
    abandoned: string;
    refunded: string;
    onAccount: string;
    refusedPro: string;
  }> {
    const scene = await seedScene();
    const states = [
      [scene.publicPickup, { status: "cancelled", paymentStatus: "failed" }],
      [scene.delivery, { status: "cancelled", paymentStatus: "refunded" }],
      [scene.pro, { status: "placed", paymentStatus: "failed" }],
    ] as const;
    for (const [orderNumber, data] of states) {
      await ctx.prisma.order.update({ where: { orderNumber }, data });
    }
    const onAccount = await place(MEMBER, pickup((await ctx.prisma.company.findFirstOrThrow()).id));
    await ctx.prisma.order.update({
      where: { orderNumber: onAccount },
      data: { status: "cancelled", paymentStatus: "not_required" },
    });
    return {
      abandoned: scene.publicPickup,
      refunded: scene.delivery,
      onAccount,
      refusedPro: scene.pro,
    };
  }

  it("sort une carte abandonnée de la liste, et de son total", async () => {
    const scene = await seedSettlements();

    const page = await list("");

    expect(numbersOf(page.rows)).toEqual(
      [scene.refunded, scene.onAccount, scene.refusedPro].sort(),
    );
    expect(page.total).toBe(3);
  });

  it("« Masquer les annulées » ne garde que les commandes vivantes, total compris", async () => {
    const scene = await seedSettlements();

    const page = await list("?hideCancelled=true");

    expect(numbersOf(page.rows)).toEqual([scene.refusedPro]);
    expect(page.total).toBe(1);
    // Un état demandé l'emporte : on retrouve les annulées en les cherchant.
    expect(numbersOf((await list("?hideCancelled=true&status=cancelled")).rows)).toEqual(
      [scene.refunded, scene.onAccount].sort(),
    );
    // Les tentatives sont toutes annulées : leur vue ne se vide pas.
    expect(numbersOf((await list("?view=abandoned_attempts&hideCancelled=true")).rows)).toEqual([
      scene.abandoned,
    ]);
  });

  it("ne rend qu'elle dans la vue des tentatives, et la retrouve par son numéro", async () => {
    const scene = await seedSettlements();

    const page = await list("?view=abandoned_attempts");

    expect(numbersOf(page.rows)).toEqual([scene.abandoned]);
    expect(page.total).toBe(1);
    expect(numbersOf((await list(`?view=abandoned_attempts&q=${scene.abandoned}`)).rows)).toEqual([
      scene.abandoned,
    ]);
    // Les deux listes sont disjointes : la recherche ne la fait pas revenir.
    expect((await list(`?q=${scene.abandoned}`)).rows).toHaveLength(0);
  });

  it("refuse une vue inconnue en 400", async () => {
    await ctx.asSub(E2E_STAFF_SUB).get("/admin/orders?view=toutes").expect(400);
  });
});

describe("GET /admin/orders — la porte", () => {
  /** Un rôle créé à l'écran, qui ne tient que ces droits, et une personne qui le porte. */
  async function holderOf(key: string, grants: readonly RoleGrant[]): Promise<request.Agent> {
    await ctx
      .asSub(E2E_STAFF_SUB)
      .post("/admin/staff-roles")
      .send({ key, label: key, grants })
      .expect(201);
    const sub = `staff-${key}`;
    await ctx.prisma.staffUser.create({
      data: {
        firstName: "Test",
        lastName: key,
        email: `${key}@lfc.test`,
        role: null,
        roleKey: key,
        status: "active",
        auth0Id: sub,
      },
    });
    return ctx.asSub(sub);
  }

  it("reste fermée en 403 à qui ne lit pas les commandes", async () => {
    const agent = await holderOf("retrait-seul", [
      { resource: "handover_counter", action: "read" },
    ]);

    await agent.get("/admin/orders?clientele=public").expect(403);
  });
});
