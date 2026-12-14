/**
 * La scène des e2e de ce que le catalogue de la Folie Shop publie
 * (`folie-shop-listing`, `folie-shop-channels`) : des produits MIS EN LIGNE
 * par les vraies routes — catégorie, brouillon, prix, image, adresse,
 * publication —, pour que la vitrine et les lectures publiées se lisent sur
 * ce que la règle de publication a réellement laissé passer.
 */
import { E2E_STAFF_SUB, jsonBody, type E2eContext } from "./e2e-harness.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";

export const PRODUCTS = "/folie-shop/admin/products";

const PARCEL = { lengthMm: 300, widthMm: 200, heightMm: 20, weightGrams: 180 };

export interface OnlineProduct {
  readonly id: string;
  readonly slug: string;
  /** Les déclinaisons, dans l'ordre de création. */
  readonly variants: readonly {
    readonly id: string;
    readonly sku: string;
    readonly sizeId: string | null;
    readonly colourId: string | null;
  }[];
}

interface ProductRead {
  readonly defaultVariantId: string | null;
  readonly variants: OnlineProduct["variants"];
}

/** Les gestes de la scène, sur le contexte que `ctx()` rend au moment de l'appel. */
export function shelfScene(ctx: () => E2eContext) {
  const admin = () => ctx().asSub(E2E_STAFF_SUB);
  /** Une image déposée à la médiathèque ; la même à chaque dépôt (l'URL est son hachage). */
  async function picture(): Promise<string> {
    const png = Buffer.alloc(24);
    png.writeUInt32BE(0x89504e47, 0);
    png.writeUInt32BE(0x0d0a1a0a, 4);
    png.writeUInt32BE(800, 16);
    png.writeUInt32BE(600, 20);
    const response = await admin().post("/media").attach("file", png, "image.png").expect(201);
    return jsonBody<{ url: string }>(response).url;
  }

  async function category(slug: string, requiredAxes: string[] = []): Promise<string> {
    const response = await admin()
      .post("/folie-shop/admin/categories")
      .set(INTENT_KEY, freshIntent())
      .send({
        name: { fr: slug },
        parentId: null,
        slug,
        template: { requiredAxes, requiresComposition: false, defaultParcel: PARCEL },
      })
      .expect(201);
    return jsonBody<{ id: string }>(response).id;
  }

  async function read(id: string): Promise<ProductRead> {
    return jsonBody<ProductRead>(await admin().get(`${PRODUCTS}/${id}`).expect(200));
  }

  async function publish(id: string, slug: string): Promise<OnlineProduct> {
    await admin()
      .patch(`${PRODUCTS}/${id}/gallery`)
      .send({ images: [await picture()] })
      .expect(204);
    await admin().post(`${PRODUCTS}/${id}/publish`).expect(204);
    return { id, slug, variants: (await read(id)).variants };
  }

  /** Un mug en ligne : sa déclinaison unique à `priceCents`. */
  async function onlineMug(categoryId: string, slug: string, priceCents: number) {
    const draft = await admin()
      .post(PRODUCTS)
      .set(INTENT_KEY, freshIntent())
      .send({ name: { fr: `Mug ${slug}` }, categoryId, slug })
      .expect(201);
    const id = jsonBody<{ id: string }>(draft).id;
    const { defaultVariantId } = await read(id);
    await admin()
      .patch(`${PRODUCTS}/${id}/variants/${String(defaultVariantId)}/price`)
      .send({ priceCents })
      .expect(204);
    return publish(id, slug);
  }

  /** Une grille de tailles et des couleurs, pour des t-shirts. */
  async function wardrobe(codes: string[], colourNames: string[]) {
    const chart = await admin()
      .post("/folie-shop/admin/size-charts")
      .set(INTENT_KEY, freshIntent())
      .send({ name: { fr: "Adulte" }, sizes: codes.map((code) => ({ code })) })
      .expect(201);
    const chartId = jsonBody<{ id: string }>(chart).id;
    const sizes = await ctx().prisma.folieShopSize.findMany({ where: { sizeChartId: chartId } });
    const colours: Record<string, string> = {};
    for (const [n, fr] of colourNames.entries()) {
      const colour = await admin()
        .post("/folie-shop/admin/colours")
        .send({ name: { fr }, hex: `#0000${String(10 + n)}` })
        .expect(201);
      colours[fr] = jsonBody<{ id: string }>(colour).id;
    }
    const sizeIds = Object.fromEntries(sizes.map((size) => [size.code, size.id]));
    return { chartId, sizeIds, colours };
  }

  /** Un t-shirt en ligne : la grille croisée de `sizes` × `colours`, à `priceCents`. */
  async function onlineTee(
    categoryId: string,
    slug: string,
    room: Awaited<ReturnType<typeof wardrobe>>,
    picks: { sizes: string[]; colours: string[]; priceCents: number; fit?: string },
  ) {
    const colourIds = picks.colours.map((name) => room.colours[name] ?? name);
    const draft = await admin()
      .post(PRODUCTS)
      .set(INTENT_KEY, freshIntent())
      .send({
        name: { fr: `T-shirt ${slug}` },
        categoryId,
        slug,
        axes: { sizeChartId: room.chartId, colourIds, formats: [] },
      })
      .expect(201);
    const id = jsonBody<{ id: string }>(draft).id;
    await admin()
      .post(`${PRODUCTS}/${id}/variants/generate`)
      .send({
        sizeIds: picks.sizes.map((code) => room.sizeIds[code] ?? code),
        colourIds,
        formatIds: [],
        priceCents: picks.priceCents,
      })
      .expect(201);
    for (const colourId of colourIds) {
      await admin()
        .patch(`${PRODUCTS}/${id}/colours/${colourId}/media`)
        .send({ images: [await picture()] })
        .expect(204);
    }
    if (picks.fit !== undefined) {
      await admin()
        .patch(`${PRODUCTS}/${id}/fit`)
        .send({ fit: picks.fit, model: null })
        .expect(204);
    }
    return publish(id, slug);
  }

  return { admin, category, onlineMug, wardrobe, onlineTee, read };
}
