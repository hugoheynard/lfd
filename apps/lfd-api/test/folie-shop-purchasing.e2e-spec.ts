/**
 * E2E des **achats de la Folie Shop** — fournisseurs, cartons, commandes
 * fournisseur sous `/folie-shop/admin/purchasing/…`, et le classement de
 * déclinaisons que le catalogue publie (`documentation/folie-shop/plan-stock.md`,
 * § 4.1–4.3, § 4.6, § 11, lot S3).
 *
 * Ce que ces e2e éprouvent et qu'aucun test unitaire ne peut prouver :
 * l'unicité partielle du nom d'un fournisseur en service ; le compteur des
 * références sous deux brouillons simultanés ; la base qui refuse de
 * réécrire le contenu d'un carton et les lignes d'une commande passée ; la
 * destination lue par la porte du stock ; le prix lisible sous le seul droit
 * de la valeur ; le classement lu sur les vraies tables du catalogue.
 */
import { VariantClassificationReader } from "../src/folie-shop/catalogue/channels/index.js";
import { MediaStore } from "../src/platform/storage/media-store.js";
import { staffWithRole } from "./delivery-driver-scene.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, jsonBody, type E2eContext } from "./e2e-harness.js";
import { shelfScene } from "./folie-shop-shelf-scene.js";
import { InMemoryMediaStore } from "./in-memory-media-store.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";

const SUPPLIERS = "/folie-shop/admin/purchasing/suppliers";
const PACKS = "/folie-shop/admin/purchasing/supplier-packs";
const ORDERS = "/folie-shop/admin/purchasing/orders";
const PRICES = "/folie-shop/admin/purchasing/order-prices";
const LOCATIONS = "/folie-shop/admin/stock/locations";

interface Created {
  readonly id: string;
}
interface OrderView {
  readonly reference: string;
  readonly status: string;
  readonly currencyCode: string;
  readonly estimatedArrivalOn: string;
  readonly pieces: number;
  readonly lines: readonly {
    readonly id: string;
    readonly priced: boolean;
    readonly items: readonly { readonly sku: string; readonly pieces: number }[];
  }[];
}
interface PricingView {
  readonly currencyCode: string;
  readonly exponent: number;
  readonly totalMinor: number | null;
  readonly lines: readonly { readonly lineId: string; readonly totalMinor: number | null }[];
}

let ctx: E2eContext;

beforeAll(async () => {
  ctx = await bootstrapE2e({
    overrides: [ADMIN_VERIFIER_OVERRIDE, { token: MediaStore, value: new InMemoryMediaStore() }],
  });
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await ctx.reset();
});

const { admin, category, onlineMug, wardrobe, onlineTee } = shelfScene(() => ctx);

async function created(path: string, body: object): Promise<string> {
  const response = await admin().post(path).set(INTENT_KEY, freshIntent()).send(body).expect(201);
  return jsonBody<Created>(response).id;
}

function supplier(name = "Atelier Ningbo", currencyCode = "USD"): Promise<string> {
  return created(SUPPLIERS, {
    name,
    countryCode: "CN",
    contact: null,
    currencyCode,
    manufacturingLeadDays: 30,
    transitLeadDays: 40,
  });
}

function warehouse(): Promise<string> {
  return created(LOCATIONS, { kind: "warehouse", name: "Entrepôt de Lyon" });
}

function draft(supplierId: string, destinationLocationId: string): Promise<string> {
  return created(ORDERS, {
    supplierId,
    destinationLocationId,
    estimatedArrivalOn: null,
    supplierReference: null,
  });
}

async function readOrder(id: string): Promise<OrderView> {
  return jsonBody<OrderView>(await admin().get(`${ORDERS}/${id}`).expect(200));
}

async function mugSkus(): Promise<readonly string[]> {
  const mugs = await category("mugs");
  const a = await onlineMug(mugs, "mug-a", 1000);
  const b = await onlineMug(mugs, "mug-b", 1200);
  return [a.variants[0]?.sku ?? "", b.variants[0]?.sku ?? ""];
}

describe("Folie Shop — les fournisseurs", () => {
  it("refuse un second fournisseur en service du même nom, sans égard à la casse", async () => {
    const first = await supplier();
    const response = await admin()
      .post(SUPPLIERS)
      .set(INTENT_KEY, freshIntent())
      .send({
        name: "ATELIER NINGBO",
        countryCode: "CN",
        contact: null,
        currencyCode: "CNY",
        manufacturingLeadDays: 0,
        transitLeadDays: 0,
      })
      .expect(409);
    expect(jsonBody<{ code: string }>(response).code).toBe("folie_shop.supplier.name_taken");

    await admin().post(`${SUPPLIERS}/${first}/archive`).expect(204);
    await supplier("Atelier Ningbo", "CNY");
    await admin().post(`${SUPPLIERS}/${first}/restore`).expect(409);
  });

  it("refuse une devise sans exposant connu", async () => {
    const response = await admin()
      .post(SUPPLIERS)
      .set(INTENT_KEY, freshIntent())
      .send({
        name: "Atelier X",
        countryCode: "CN",
        contact: null,
        currencyCode: "XYZ",
        manufacturingLeadDays: 0,
        transitLeadDays: 0,
      })
      .expect(400);
    expect(jsonBody<{ code: string }>(response).code).toBe(
      "folie_shop.purchasing.currency_unknown",
    );
  });
});

describe("Folie Shop — les cartons fournisseur", () => {
  it("déclare un assortiment, dont la base refuse ensuite de réécrire le contenu", async () => {
    const [skuA, skuB] = await mugSkus();
    const supplierId = await supplier();
    const packId = await created(PACKS, {
      supplierId,
      reference: "ASSORT-MUGS",
      barcode: null,
      lines: [
        { sku: skuA, pieces: 6 },
        { sku: skuB, pieces: 6 },
      ],
    });
    const packs = await admin().get(PACKS).query({ supplierId }).expect(200);
    expect(jsonBody<readonly { id: string }[]>(packs).map((pack) => pack.id)).toEqual([packId]);

    await expect(
      ctx.prisma.folieShopSupplierPackLine.updateMany({ where: { packId }, data: { pieces: 7 } }),
    ).rejects.toThrow(/ne change pas/);
  });

  it("refuse un SKU que le catalogue ne connaît pas", async () => {
    const supplierId = await supplier();
    await admin()
      .post(PACKS)
      .set(INTENT_KEY, freshIntent())
      .send({ supplierId, reference: "X", barcode: null, lines: [{ sku: "INCONNU", pieces: 1 }] })
      .expect(400);
  });
});

describe("Folie Shop — les commandes fournisseur", () => {
  it("commande en pièces et en cartons, chiffre sous le droit de la valeur, passe et fige", async () => {
    const [skuA, skuB] = await mugSkus();
    const supplierId = await supplier();
    const packId = await created(PACKS, {
      supplierId,
      reference: "UNI-MUG-A",
      barcode: null,
      lines: [{ sku: skuA, pieces: 12 }],
    });
    const orderId = await draft(supplierId, await warehouse());
    const pieceLine = await created(`${ORDERS}/${orderId}/lines/pieces`, { sku: skuB, pieces: 10 });
    const packLine = await created(`${ORDERS}/${orderId}/lines/packs`, { packId, packCount: 3 });

    const order = await readOrder(orderId);
    expect(order).toMatchObject({ status: "draft", currencyCode: "USD", pieces: 46 });
    expect(order.reference).toMatch(/^PO-\d{4}-0001$/);
    expect(
      order.lines.map((line) => line.items.map(({ sku, pieces }) => ({ sku, pieces }))),
    ).toEqual([[{ sku: skuB, pieces: 10 }], [{ sku: skuA, pieces: 36 }]]);
    expect(JSON.stringify(order)).not.toMatch(/unitPrice/);

    await admin().post(`${ORDERS}/${orderId}/place`).expect(409);
    await admin()
      .put(`${PRICES}/${orderId}/lines/${pieceLine}`)
      .send({ unitPriceMinor: 450 })
      .expect(204);
    await admin()
      .put(`${PRICES}/${orderId}/lines/${packLine}`)
      .send({ unitPriceMinor: 399 })
      .expect(204);
    const pricing = jsonBody<PricingView>(await admin().get(`${PRICES}/${orderId}`).expect(200));
    expect(pricing).toMatchObject({
      currencyCode: "USD",
      exponent: 2,
      totalMinor: 4500 + 36 * 399,
    });

    await admin().post(`${ORDERS}/${orderId}/place`).expect(204);
    await admin().post(`${ORDERS}/${orderId}/place`).expect(204);
    await admin()
      .put(`${PRICES}/${orderId}/lines/${pieceLine}`)
      .send({ unitPriceMinor: 1 })
      .expect(409);
    await expect(
      ctx.prisma.folieShopPurchaseOrderLine.update({
        where: { id: pieceLine },
        data: { unitPriceMinor: 1 },
      }),
    ).rejects.toThrow(/figées/);

    const archived = await admin().post(`${SUPPLIERS}/${supplierId}/archive`).expect(409);
    expect(jsonBody<{ message: string }>(archived).message).toContain(order.reference);
    await admin().post(`${ORDERS}/${orderId}/close`).expect(204);
    await admin().post(`${SUPPLIERS}/${supplierId}/archive`).expect(204);
  });

  it("refuse une destination qui n'est pas un entrepôt en service", async () => {
    const supplierId = await supplier();
    const shop = await created(LOCATIONS, { kind: "shop", name: "Boutique Bellecour" });
    await admin()
      .post(ORDERS)
      .set(INTENT_KEY, freshIntent())
      .send({
        supplierId,
        destinationLocationId: shop,
        estimatedArrivalOn: null,
        supplierReference: null,
      })
      .expect(409);
  });

  /** Régression : la commande se chargeait sans verrou, la seconde clôture finissait en 500. */
  it("des clôtures simultanées passent toutes, et la commande est soldée", async () => {
    const [sku] = await mugSkus();
    const orderId = await draft(await supplier(), await warehouse());
    const lineId = await created(`${ORDERS}/${orderId}/lines/pieces`, { sku, pieces: 10 });
    await admin()
      .put(`${PRICES}/${orderId}/lines/${lineId}`)
      .send({ unitPriceMinor: 450 })
      .expect(204);
    await admin().post(`${ORDERS}/${orderId}/place`).expect(204);
    const answers = await Promise.all(
      Array.from({ length: 6 }, () => admin().post(`${ORDERS}/${orderId}/close`)),
    );
    expect(answers.map(({ status }) => status)).toEqual(answers.map(() => 204));
    expect(await readOrder(orderId)).toMatchObject({ status: "closed" });
  });

  it("deux brouillons simultanés tirent deux numéros distincts", async () => {
    const supplierId = await supplier();
    const destination = await warehouse();
    const ids = await Promise.all([draft(supplierId, destination), draft(supplierId, destination)]);
    const references = await Promise.all(ids.map(async (id) => (await readOrder(id)).reference));
    expect(new Set(references).size).toBe(2);
  });

  it("les prix ne se lisent qu'avec le droit de la valeur", async () => {
    const supplierId = await supplier();
    const orderId = await draft(supplierId, await warehouse());
    await admin()
      .post("/admin/staff-roles")
      .send({
        key: "achats",
        label: "Achats, sans la valeur",
        grants: [{ resource: "folie_shop_purchasing", action: "write" }],
      })
      .expect(201);
    const buyer = await staffWithRole(ctx, "acheteur", "achats");
    await buyer.agent.get(`${ORDERS}/${orderId}`).expect(200);
    await buyer.agent.get(`${PRICES}/${orderId}`).expect(403);
  });
});

describe("VariantClassificationReader — le classement d'une déclinaison", () => {
  it("rend produit, catégorie, taille et couleur, par SKU", async () => {
    const tees = await category("t-shirts", ["size", "colour"]);
    const room = await wardrobe(["S", "M"], ["Noir"]);
    const tee = await onlineTee(tees, "tee", room, {
      sizes: ["S", "M"],
      colours: ["Noir"],
      priceCents: 2500,
    });
    const skus = tee.variants.map((variant) => variant.sku);

    const read = await ctx.app
      .get(VariantClassificationReader)
      .classificationsOf([...skus, "INCONNU"]);

    expect(read.size).toBe(2);
    expect(read.get(skus[0] ?? "")).toMatchObject({
      productId: tee.id,
      categoryId: tees,
      sizeCode: "S",
      colourName: { fr: "Noir" },
      supplierReference: null,
      active: true,
    });
  });
});
