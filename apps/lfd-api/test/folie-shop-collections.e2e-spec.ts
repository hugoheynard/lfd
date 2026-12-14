/**
 * E2E des **collections de la Folie Shop**, sous `/folie-shop/admin/collections`
 * (`documentation/folie-shop/plan-catalogue.md`, § 5.7, § 5.9, § 5.11, lot C7).
 *
 * Ce que ces e2e éprouvent et qu'aucun test unitaire ne peut prouver : l'ordre
 * choisi se relit à travers la vraie table ; un produit archivé garde sa place
 * et un produit supprimé cesse de compter, dans la requête ; deux ajouts
 * simultanés ne se perdent pas (verrou de la ligne). La collection elle-même :
 * `folie-shop-collection-page`.
 */
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, jsonBody, type E2eContext } from "./e2e-harness.js";
import { collectionScene, COLLECTIONS, PRODUCTS } from "./folie-shop-collection-scene.js";

/** Assez d'ajouts simultanés pour qu'une écriture perdue se voie sans verrou. */
const PARALLEL_ADDS = 6;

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

const { admin, declare, mugs, read, order, add } = collectionScene(() => ctx);

describe("Folie Shop — les produits d'une collection", () => {
  it("ajoute, range à la main, retire, et relit l'ordre choisi", async () => {
    const [a = "", b = "", c = ""] = await mugs(3);
    const id = await declare("Nouveautés", "nouveautes");

    await add(id, a).expect(204);
    await add(id, b).expect(204);
    await add(id, c, 0).expect(204);
    expect(await order(id)).toEqual([c, a, b]);

    await admin()
      .patch(`${COLLECTIONS}/${id}/products/order`)
      .send({ productIds: [b, c, a] })
      .expect(204);
    expect(await order(id)).toEqual([b, c, a]);

    await admin().post(`${COLLECTIONS}/${id}/products/${c}/remove`).expect(204);
    expect(await order(id)).toEqual([b, a]);
  });

  it("refuse un doublon (409), un inconnu (404), une place hors liste et un ordre incomplet (400)", async () => {
    const [a = "", b = ""] = await mugs(2);
    const id = await declare("Nouveautés", "nouveautes");
    await add(id, a).expect(204);

    await add(id, a).expect(409);
    await add(id, "inconnu").expect(404);
    await add(id, b, 5).expect(400);
    await admin()
      .patch(`${COLLECTIONS}/${id}/products/order`)
      .send({ productIds: [a, b] })
      .expect(400);
    await admin().post(`${COLLECTIONS}/${id}/products/${b}/remove`).expect(409);
    expect(await order(id)).toEqual([a]);
  });

  it("un produit archivé garde sa place ; un produit supprimé cesse de compter", async () => {
    const [a = "", b = "", c = ""] = await mugs(3);
    const id = await declare("Nouveautés", "nouveautes");
    for (const product of [a, b, c]) {
      await add(id, product).expect(204);
    }

    await admin().post(`${PRODUCTS}/${b}/archive`).expect(204);
    expect((await read(id)).products).toEqual([
      expect.objectContaining({ productId: a, status: "draft" }),
      expect.objectContaining({ productId: b, status: "archived" }),
      expect.objectContaining({ productId: c, status: "draft" }),
    ]);

    await admin().post(`${PRODUCTS}/${b}/delete`).expect(204);
    expect(await order(id)).toEqual([a, c]);
    const [listed] = jsonBody<{ productCount: number }[]>(
      await admin().get(COLLECTIONS).expect(200),
    );
    expect(listed?.productCount).toBe(2);
    await add(id, b).expect(404);
    await admin()
      .patch(`${COLLECTIONS}/${id}/products/order`)
      .send({ productIds: [c, a] })
      .expect(204);
    expect(await order(id)).toEqual([c, a]);
  });

  it("des ajouts simultanés à la même collection ne se perdent pas", async () => {
    const products = await mugs(PARALLEL_ADDS);
    const id = await declare("Nouveautés", "nouveautes");

    const statuses = await Promise.all(products.map(async (p) => (await add(id, p)).status));

    expect(statuses).toEqual(products.map(() => 204));
    expect(new Set(await order(id))).toEqual(new Set(products));
  });
});
