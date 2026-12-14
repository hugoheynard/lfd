/**
 * La scène commune aux e2e des collections de la Folie Shop
 * (`folie-shop-collections`, `folie-shop-collection-page`) : déclarer une
 * collection, semer des produits par les vraies routes, relire.
 */
import { E2E_STAFF_SUB, jsonBody, type E2eContext } from "./e2e-harness.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";

export const COLLECTIONS = "/folie-shop/admin/collections";
export const PRODUCTS = "/folie-shop/admin/products";

export interface CollectionView {
  readonly id: string;
  readonly slug: string;
  readonly formerSlugs: readonly string[];
  readonly schedule: { readonly startsAt: string | null; readonly endsAt: string | null };
  readonly coverUrl: string | null;
  readonly status: string;
  readonly products: readonly { readonly productId: string; readonly status: string }[];
}

/** Les gestes de la scène, sur le contexte que `ctx()` rend au moment de l'appel. */
export function collectionScene(ctx: () => E2eContext) {
  const admin = () => ctx().asSub(E2E_STAFF_SUB);

  async function declare(fr: string, slug: string): Promise<string> {
    const response = await admin()
      .post(COLLECTIONS)
      .set(INTENT_KEY, freshIntent())
      .send({ name: { fr }, slug })
      .expect(201);
    return jsonBody<{ id: string }>(response).id;
  }

  /** `count` mugs en brouillon, dans une catégorie neuve. */
  async function mugs(count: number): Promise<string[]> {
    const category = await admin()
      .post("/folie-shop/admin/categories")
      .set(INTENT_KEY, freshIntent())
      .send({
        name: { fr: "Mugs" },
        parentId: null,
        slug: "mugs",
        template: { requiredAxes: [], requiresComposition: false, defaultParcel: null },
      })
      .expect(201);
    const categoryId = jsonBody<{ id: string }>(category).id;
    const ids: string[] = [];
    for (let n = 0; n < count; n += 1) {
      const product = await admin()
        .post(PRODUCTS)
        .set(INTENT_KEY, freshIntent())
        .send({ name: { fr: `Mug ${String(n)}` }, categoryId })
        .expect(201);
      ids.push(jsonBody<{ id: string }>(product).id);
    }
    return ids;
  }

  async function read(id: string): Promise<CollectionView> {
    return jsonBody<CollectionView>(await admin().get(`${COLLECTIONS}/${id}`).expect(200));
  }

  const order = async (id: string) => (await read(id)).products.map((p) => p.productId);

  function add(id: string, productId: string, position?: number) {
    return admin()
      .post(`${COLLECTIONS}/${id}/products`)
      .send(position === undefined ? { productId } : { productId, position });
  }

  return { admin, declare, mugs, read, order, add };
}
