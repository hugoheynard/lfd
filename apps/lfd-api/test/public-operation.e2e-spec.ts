/**
 * E2E d'**une opération montrée seule aux particuliers**
 * (`documentation/operations-datees/plan-galette-des-rois-b2c.md`, G1 à G3).
 *
 * Ce que seul le vrai chemin prouve : la clé posée par la route de l'équipe
 * réduit le rayon public et l'espace perso, et eux seuls — le rayon pro, le
 * réassort, la saisie d'un particulier par l'équipe et le site de l'agence
 * lisent exactement ce qu'ils lisaient. Et ce qui n'est plus montré ne se
 * commande plus, même par un appel direct.
 *
 * La scène est celle des cadeaux : la galette dans la sélection d'une opération
 * sans fin, un article ordinaire, et le cidre offert, masqué aux particuliers.
 */
import { randomUUID } from "node:crypto";

import type { CustomerShelfPricesView } from "@lfd/backoffice-contracts";
import {
  OUTSIDE_PUBLIC_OPERATION,
  type PlacedOrderResponse,
  type PublicOrderOpeningView,
  type ShopCatalogueView,
} from "@lfd/contracts";
import { QueryBus } from "@nestjs/cqrs";

import { ReadShopCatalogueQuery } from "../src/lafoliecoffee/catalog/application/queries/read-shop-catalogue.js";
import { ResupplyCatalogue } from "../src/lafoliecoffee/resupply/domain/resupply-catalogue.js";
import { AdminTokenVerifier } from "../src/platform/auth/admin-token.verifier.js";
import { CompanyStatus, CustomerRole } from "../src/platform/database/client/client.js";
import { cardProvidersOverride } from "./card-payments.js";
import {
  bootstrapE2e,
  E2E_STAFF_SUB,
  jsonBody,
  serviceDay,
  type E2eContext,
} from "./e2e-harness.js";
import { attachTo, createCompany } from "./factories.js";
import { OPERATIONS, stubAdminVerifier } from "./operations-at-commerce-scene.js";
import {
  accountCustomer,
  CIDER,
  createOffer,
  customer,
  GALETTE,
  giftDecor,
  amongLines,
  linesOf,
  OPERATION,
  order,
  OTHER,
  type TestCustomer,
} from "./order-gifts-scene.js";
import { payByCard, pickupSite } from "./order-factory.js";

let ctx: E2eContext;

beforeAll(async () => {
  ctx = await bootstrapE2e({
    overrides: [
      { token: AdminTokenVerifier, value: stubAdminVerifier },
      cardProvidersOverride("pi_operation_seule"),
    ],
  });
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await ctx.reset();
  await giftDecor(ctx);
});

const staff = () => ctx.asSub(E2E_STAFF_SUB);

const setOpening = (patch: Record<string, unknown>, status = 204) =>
  staff().patch("/admin/order-opening").send(patch).expect(status);

const showOnly = (key: string | null) => setOpening({ b2cOperationKey: key });

async function publicShelf(): Promise<ShopCatalogueView> {
  return jsonBody<ShopCatalogueView>(await ctx.http().get("/shop/catalogue").expect(200));
}

async function mine(sub: string): Promise<ShopCatalogueView> {
  return jsonBody<ShopCatalogueView>(await ctx.asSub(sub).get("/shop/catalogue/mine").expect(200));
}

const skusOf = (view: ShopCatalogueView) => view.items.map(({ sku }) => sku);

async function content(skus: readonly string[]) {
  return {
    fulfillmentMethod: "pickup",
    requestedWindow: { start: "07:00", end: "08:00" },
    pickupAddressId: await pickupSite(ctx.prisma),
    requestedDeliveryDate: serviceDay(),
    note: "",
    lines: skus.map((sku) => ({ sku, quantity: 1 })),
  };
}

const basket = async (skus: readonly string[]) => ({
  idempotencyKey: randomUUID(),
  salesTerms: null,
  ...(await content(skus)),
});

const placeAs = async (sub: string, skus: readonly string[], status: number) =>
  ctx
    .asSub(sub)
    .post("/orders")
    .send(await basket(skus))
    .expect(status);

let ipSequence = 0;
/** Une adresse cliente par commande : le limiteur de la route publique compte par adresse. */
function nextIp(): string {
  ipSequence += 1;
  return `198.51.100.${String(ipSequence)}`;
}

const placeAsGuest = async (
  skus: readonly string[],
  status: number,
  email = "camille@visiteur.fr",
) =>
  ctx
    .http()
    .post("/shop/orders")
    .set("x-lfc-client-ip", nextIp())
    .send({ ...(await basket(skus)), buyer: { firstName: "Camille", email, phone: "0600000000" } })
    .expect(status);

const refusalOf = (response: Parameters<typeof jsonBody>[0]) =>
  jsonBody<{ readonly code: string; readonly message: string }>(response);

describe("le réglage", () => {
  const publicSetting = async () =>
    jsonBody<PublicOrderOpeningView>(await ctx.http().get("/order-opening").expect(200));

  it("sert la clé posée, la garde sous un ancien écran, et l'ôte sur `null`", async () => {
    expect(await publicSetting()).not.toHaveProperty("b2cOperationKey");

    await showOnly(OPERATION);
    expect(await publicSetting()).toMatchObject({ b2cOperationKey: OPERATION });

    // Un écran qui ne connaît pas le champ ne l'envoie pas : rien n'est effacé.
    await setOpening({ ordersOpenToB2c: false });
    expect(await publicSetting()).toMatchObject({
      ordersOpenToB2c: false,
      b2cOperationKey: OPERATION,
    });

    await showOnly(null);
    expect(await publicSetting()).not.toHaveProperty("b2cOperationKey");
  });

  it("refuse une opération inconnue, masquée, réservée aux pros ou archivée", async () => {
    const codeFor = async (key: string) =>
      refusalOf(await setOpening({ b2cOperationKey: key }, 409)).code;
    const operation = `${OPERATIONS}/${OPERATION}`;

    expect(await codeFor("paques")).toBe("order_opening.public_operation_unknown");
    await staff().put(`${operation}/visibility`).send({ hidden: true });
    expect(await codeFor(OPERATION)).toBe("order_opening.public_operation_hidden");
    await ctx.prisma.catalogOperation.update({
      where: { key: OPERATION },
      data: { hidden: false, audience: "pro" },
    });
    expect(await codeFor(OPERATION)).toBe("order_opening.public_operation_pro_only");
    await ctx.prisma.catalogOperation.update({
      where: { key: OPERATION },
      data: { audience: "both", withdrawnAt: new Date() },
    });
    expect(await codeFor(OPERATION)).toBe("order_opening.public_operation_archived");
    expect(await publicSetting()).not.toHaveProperty("b2cOperationKey");
  });
});

describe("ce que voient les particuliers", () => {
  it("la galette seule, au rayon public comme dans l'espace perso", async () => {
    const buyer = await customer(ctx);
    expect(skusOf(await publicShelf()).length).toBeGreaterThan(1);

    await showOnly(OPERATION);

    for (const view of [await publicShelf(), await mine(buyer.sub)]) {
      expect(skusOf(view)).toEqual([GALETTE]);
      expect(view.operations.map(({ key }) => key)).toEqual([OPERATION]);
      expect(view.shelves).toEqual([]);
    }
  });

  it("une société fermée, servie au rayon public, ne voit que la galette aussi", async () => {
    const buyer = await customer(ctx);
    const closed = await createCompany(ctx.prisma, { status: CompanyStatus.terminated });
    await attachTo(ctx.prisma, buyer.id, closed.id, CustomerRole.owner);
    await showOnly(OPERATION);

    expect(skusOf(await mine(buyer.sub))).toEqual([GALETTE]);
  });

  /** Les incontournables ne se lisent qu'au rayon pro : le choix ne les touche pas. */
  it("les incontournables des pros ne bougent pas", async () => {
    for (const sku of [GALETTE, OTHER]) {
      await staff()
        .put(`/admin/catalog/${sku}/featured`)
        .send({ audience: "pro", featured: true })
        .expect(204);
    }
    await showOnly(OPERATION);

    const response = await ctx.http().get("/shop/featured?audience=pro").expect(200);

    expect(response.body).toHaveLength(2);
  });

  /** Échoue fermé : jamais le catalogue entier. */
  it.each([
    ["masquée", { hidden: true }],
    ["archivée", { withdrawnAt: new Date() }],
    [
      "terminée",
      {
        orderUntil: new Date(Date.now() - 1),
        pickupFrom: new Date(serviceDay(-5)),
        pickupUntil: new Date(serviceDay(-2)),
      },
    ],
  ])("opération %s après coup : plus rien ne se montre ni ne se commande", async (_case, data) => {
    const buyer = await customer(ctx);
    await showOnly(OPERATION);
    await ctx.prisma.catalogOperation.update({ where: { key: OPERATION }, data });

    const nothing = { shelves: [], items: [], operations: [] };
    expect(await publicShelf()).toEqual(nothing);
    expect(await mine(buyer.sub)).toEqual(nothing);
    const refused = refusalOf(await placeAsGuest([GALETTE], 409));
    expect(refused.code).toBe(OUTSIDE_PUBLIC_OPERATION);
    expect(refused.message).toContain("rien à vendre aux particuliers");
    expect(await ctx.prisma.order.count()).toBe(0);
  });
});

describe("ce qui ne bouge pas", () => {
  it("le rayon pro, le réassort, la saisie par l'équipe et la vue de l'agence", async () => {
    const pro = await accountCustomer(ctx);
    const read = async () => ({
      proMine: await mine(pro.sub),
      proVisit: (await ctx.http().get("/shop/catalogue?audience=pro").expect(200)).body as unknown,
      resupply: await ctx.app.get(ResupplyCatalogue).articles(),
      counter: jsonBody<CustomerShelfPricesView>(
        await staff().get("/admin/counter/particular-orders/shelf-prices").expect(200),
      ),
      agency: await ctx.app
        .get(QueryBus)
        .execute<ReadShopCatalogueQuery, ShopCatalogueView>(new ReadShopCatalogueQuery("fr")),
    });
    const before = await read();
    expect(before.counter.items.length).toBeGreaterThan(1);

    await showOnly(OPERATION);

    expect(skusOf(await publicShelf())).toEqual([GALETTE]);
    expect(await read()).toEqual(before);
  });
});

describe("la passation", () => {
  let buyer: TestCustomer;

  beforeEach(async () => {
    buyer = await customer(ctx);
    await showOnly(OPERATION);
  });

  it("refuse un autre article à l'invité et au connecté, sans rien écrire", async () => {
    const people = await ctx.prisma.user.count();

    for (const response of [
      await placeAsGuest([GALETTE, OTHER], 409),
      await placeAs(buyer.sub, [OTHER], 409),
    ]) {
      const refused = refusalOf(response);
      expect(refused.code).toBe(OUTSIDE_PUBLIC_OPERATION);
      expect(refused.message).toContain("Retirez de votre commande");
    }

    expect(await ctx.prisma.order.count()).toBe(0);
    expect(await ctx.prisma.user.count()).toBe(people);
  });

  it("prend la galette, avec son cadeau : la ligne offerte n'est pas jugée", async () => {
    await createOffer(ctx);
    const announced = (await ctx.http().get("/shop/gifts").expect(200)).body as unknown;
    expect(announced).toMatchObject([{ item: { sku: CIDER }, skus: [GALETTE] }]);

    const asGuest = jsonBody<PlacedOrderResponse>(await placeAsGuest([GALETTE], 201));
    const connected = jsonBody<PlacedOrderResponse>(await placeAs(buyer.sub, [GALETTE], 201));

    for (const { id } of [asGuest, connected]) {
      expect(await linesOf(ctx, id)).toEqual([`${GALETTE}×1`, `${CIDER}×1*`]);
    }
  });

  it("une exemption ouvre la boutique fermée, sans élargir ce qu'elle vend", async () => {
    await setOpening({ ordersOpenToB2c: false });
    const email = "essai@visiteur.fr";
    await staff()
      .post("/admin/order-opening/exemptions")
      .send({ kind: "email", email })
      .expect(201);

    await placeAsGuest([GALETTE], 201, email);
    expect(refusalOf(await placeAsGuest([OTHER], 409, email)).code).toBe(OUTSIDE_PUBLIC_OPERATION);
  });

  it("laisse le pro commander ce qu'il veut, et l'équipe saisir pour un particulier", async () => {
    const pro = await accountCustomer(ctx);
    await placeAs(pro.sub, [OTHER], 201);

    const counter = { ...(await content([OTHER])), buyerUserId: buyer.id };
    const route = "/admin/counter/particular-orders";
    const seen = jsonBody<{ readonly amounts: { readonly totalCents: number } | null }>(
      await staff().post(`${route}/estimate`).send(counter).expect(200),
    );
    await staff()
      .post(route)
      .set("Idempotency-Key", randomUUID())
      .send({ ...counter, expectedTotalCents: seen.amounts?.totalCents })
      .expect(201);
  });
});

describe("la modification par un particulier", () => {
  it("garde ce qui était commandé, refuse un article ajouté, ignore le cadeau d'avant renvoyé", async () => {
    await createOffer(ctx);
    const buyer = await customer(ctx);
    // Commandée avant le choix : un article ordinaire y est déjà.
    const placed = await order(ctx, buyer.id, {
      lines: [
        { sku: GALETTE, quantity: 1 },
        { sku: "PAI-001-1", quantity: 2 },
      ],
    });
    await amongLines(ctx, placed.id);
    await payByCard(ctx, placed);
    await showOnly(OPERATION);
    const revision = async (path: string, skus: readonly string[], status: number) =>
      ctx
        .asSub(buyer.sub)
        .post(`/orders/${placed.id}/revisions${path}`)
        .send({ ...(path === "" ? { expectedRevision: 0 } : {}), ...(await content(skus)) })
        .expect(status);

    const refused = await revision("/quote", [GALETTE, "PAI-001-1", OTHER], 409);
    expect(refusalOf(refused).code).toBe(OUTSIDE_PUBLIC_OPERATION);
    await revision("", [GALETTE, "PAI-001-1", OTHER], 409);

    // Une baisse, la ligne offerte renvoyée avec les autres.
    await revision("", [GALETTE, "PAI-001-1", CIDER], 200);
    expect(await linesOf(ctx, placed.id)).toEqual(["PAI-001-1×1", `${GALETTE}×1`, `${CIDER}×1*`]);
  });
});
