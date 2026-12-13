/**
 * E2E de la **fiche textile, de la coupe et des galeries** d'un produit de la
 * Folie Shop, sous `/folie-shop/admin/products`
 * (`documentation/folie-shop/plan-catalogue.md`, § 5.4, § 5.5, § 5.8, lot C5).
 *
 * Ce que ces e2e éprouvent et qu'aucun test unitaire ne peut prouver : la
 * fiche se range et se relit par les vraies colonnes et leurs CHECK ; une
 * image doit être déposée à la VRAIE médiathèque ; le fil des porteurs est
 * BRANCHÉ — la médiathèque nomme le produit qui affiche une image et refuse de
 * la retirer, et son remplacement repointe la galerie ; la route est gardée
 * par `folie_shop_catalogue` ; chaque geste laisse son fait au journal.
 */
import { MediaStore } from "../src/platform/storage/media-store.js";
import { bootstrapE2e, E2E_STAFF_SUB, jsonBody, type E2eContext } from "./e2e-harness.js";
import { staffWithRole } from "./delivery-driver-scene.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { InMemoryMediaStore } from "./in-memory-media-store.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";

const PRODUCTS = "/folie-shop/admin/products";
const MEDIA = "/media";

interface ProductView {
  readonly id: string;
  readonly garment: unknown;
  readonly fitting: unknown;
  readonly media: {
    readonly gallery: readonly string[];
    readonly colours: readonly { readonly colourId: string; readonly images: readonly string[] }[];
  };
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

const admin = () => ctx.asSub(E2E_STAFF_SUB);

/** Un PNG minimal et valide ; la largeur rend chaque image distincte (l'URL est le hachage). */
async function deposit(width: number): Promise<string> {
  const png = Buffer.alloc(24);
  png.writeUInt32BE(0x89504e47, 0);
  png.writeUInt32BE(0x0d0a1a0a, 4);
  png.writeUInt32BE(width, 16);
  png.writeUInt32BE(600, 20);
  const response = await admin()
    .post(MEDIA)
    .attach("file", png, `image-${String(width)}.png`);
  expect(response.status).toBe(201);
  return jsonBody<{ url: string }>(response).url;
}

/** Un t-shirt sur la grille S / M / L, en Noir et Vert, sans déclinaison. */
async function tee(): Promise<{
  id: string;
  sizeIds: string[];
  colourIds: string[];
  chartId: string;
}> {
  const category = await admin()
    .post("/folie-shop/admin/categories")
    .set(INTENT_KEY, freshIntent())
    .send({
      name: { fr: "T-shirts" },
      parentId: null,
      slug: "t-shirts",
      template: { requiredAxes: [], requiresComposition: true, defaultParcel: null },
    })
    .expect(201);
  const chart = await admin()
    .post("/folie-shop/admin/size-charts")
    .set(INTENT_KEY, freshIntent())
    .send({ name: { fr: "Adulte" }, sizes: ["S", "M", "L"].map((code) => ({ code })) })
    .expect(201);
  const chartId = jsonBody<{ id: string }>(chart).id;
  const sizes = await ctx.prisma.folieShopSize.findMany({
    where: { sizeChartId: chartId },
    orderBy: { position: "asc" },
  });
  const colourIds: string[] = [];
  for (const [n, fr] of ["Noir", "Vert"].entries()) {
    const colour = await admin()
      .post("/folie-shop/admin/colours")
      .send({ name: { fr }, hex: `#00000${String(n)}` })
      .expect(201);
    colourIds.push(jsonBody<{ id: string }>(colour).id);
  }
  const product = await admin()
    .post(PRODUCTS)
    .set(INTENT_KEY, freshIntent())
    .send({
      name: { fr: "T-shirt Folie" },
      categoryId: jsonBody<{ id: string }>(category).id,
      axes: { sizeChartId: chartId, colourIds, formats: [] },
    })
    .expect(201);
  return {
    id: jsonBody<{ id: string }>(product).id,
    sizeIds: sizes.map((size) => size.id),
    colourIds,
    chartId,
  };
}

async function read(id: string): Promise<ProductView> {
  return jsonBody<ProductView>(await admin().get(`${PRODUCTS}/${id}`).expect(200));
}

const GARMENT = {
  composition: [
    { fibre: "elastane", percent: 5 },
    { fibre: "cotton", percent: 95 },
  ],
  careInstructions: ["do_not_tumble_dry", "wash_30"],
  traceability: {
    weavingCountry: "pt",
    dyeingCountry: null,
    makingCountry: "FR",
    recycledPercent: 10,
  },
};

describe("Folie Shop — la fiche textile et la coupe", () => {
  it("range la fiche complète et la relit normalisée ; rejouée, n'écrit qu'un fait", async () => {
    const { id } = await tee();

    await admin().patch(`${PRODUCTS}/${id}/garment`).send(GARMENT).expect(204);
    await admin().patch(`${PRODUCTS}/${id}/garment`).send(GARMENT).expect(204);

    expect((await read(id)).garment).toEqual({
      composition: [
        { fibre: "cotton", percent: 95 },
        { fibre: "elastane", percent: 5 },
      ],
      careInstructions: ["wash_30", "do_not_tumble_dry"],
      traceability: {
        weavingCountry: "PT",
        dyeingCountry: null,
        makingCountry: "FR",
        recycledPercent: 10,
      },
    });
    const facts = await ctx.prisma.activityEvent.findMany({
      where: { type: "folie_shop_product.garment_changed", subjectId: id },
    });
    expect(facts).toHaveLength(1);
    expect(facts[0]?.payload).toMatchObject({
      composition: "95 % coton, 5 % élasthanne",
      care: ["lavage à 30 °C", "ne pas sécher en tambour"],
      weavingCountryName: "Portugal",
    });
  });

  it("refuse une somme de 99 %, un pays inconnu, deux lavages (400)", async () => {
    const { id } = await tee();
    const path = `${PRODUCTS}/${id}/garment`;

    await admin()
      .patch(path)
      .send({ ...GARMENT, composition: [{ fibre: "cotton", percent: 99 }] })
      .expect(400);
    await admin()
      .patch(path)
      .send({ ...GARMENT, traceability: { ...GARMENT.traceability, makingCountry: "ZZ" } })
      .expect(400);
    await admin()
      .patch(path)
      .send({ ...GARMENT, careInstructions: ["wash_30", "wash_60"] })
      .expect(400);
    expect((await read(id)).garment).toMatchObject({ composition: null, careInstructions: [] });
  });

  it("pose la coupe et le mannequin ; refuse une taille retirée de la grille (409)", async () => {
    const { id, sizeIds, chartId } = await tee();
    const path = `${PRODUCTS}/${id}/fit`;

    await admin()
      .patch(path)
      .send({ fit: "relaxed", model: { sizeId: sizeIds[1], heightCm: 185 } })
      .expect(204);
    expect((await read(id)).fitting).toEqual({
      fit: "relaxed",
      model: { sizeId: sizeIds[1], heightCm: 185 },
    });

    await admin().post(`/folie-shop/admin/size-charts/${chartId}/sizes/L/retire`).expect(204);
    await admin()
      .patch(path)
      .send({ fit: "relaxed", model: { sizeId: sizeIds[2], heightCm: 185 } })
      .expect(409);
    await admin()
      .patch(path)
      .send({ fit: "relaxed", model: { sizeId: sizeIds[1], heightCm: 231 } })
      .expect(400);
  });

  it("sert les listes fermées nommées en français", async () => {
    const response = await admin().get("/folie-shop/admin/garment-vocabulary").expect(200);
    const vocabulary = jsonBody<{
      fibres: readonly { code: string; label: string }[];
      countries: readonly unknown[];
      fits: readonly { code: string; label: string }[];
    }>(response);

    expect(vocabulary.fibres).toContainEqual({ code: "linen", label: "lin" });
    expect(vocabulary.countries).toHaveLength(249);
    expect(vocabulary.fits).toContainEqual({ code: "oversized", label: "oversize" });
  });
});

describe("Folie Shop — les galeries, porteur de la médiathèque", () => {
  it("pose la galerie générale et celle d'une couleur ; refuse une image non déposée (404)", async () => {
    const { id, colourIds } = await tee();
    const [front, back] = [await deposit(800), await deposit(801)];
    const black = colourIds[0] ?? "";

    await admin()
      .patch(`${PRODUCTS}/${id}/gallery`)
      .send({ images: [back, front] })
      .expect(204);
    await admin()
      .patch(`${PRODUCTS}/${id}/colours/${black}/media`)
      .send({ images: [front] })
      .expect(204);
    await admin()
      .patch(`${PRODUCTS}/${id}/gallery`)
      .send({ images: ["https://media.test/inconnue.webp"] })
      .expect(404);
    await admin()
      .patch(`${PRODUCTS}/${id}/gallery`)
      .send({ images: [front, front] })
      .expect(400);

    expect((await read(id)).media).toEqual({
      gallery: [back, front],
      colours: [{ colourId: black, images: [front] }],
    });
  });

  it("nomme le produit parmi les porteurs et REFUSE de retirer l'image qu'il affiche", async () => {
    const { id } = await tee();
    const image = await deposit(802);
    await admin()
      .patch(`${PRODUCTS}/${id}/gallery`)
      .send({ images: [image] })
      .expect(204);

    const carriers = await admin().get(`${MEDIA}/carriers`).query({ url: image }).expect(200);
    expect(jsonBody<unknown>(carriers)).toEqual([
      { kind: "folie_shop_product", id, label: "T-shirt Folie" },
    ]);
    expect((await admin().delete(`${MEDIA}?url=${encodeURIComponent(image)}`)).status).toBe(409);
  });

  it("garde la galerie d'une couleur retirée de l'axe, sans la montrer", async () => {
    const { id, colourIds, chartId } = await tee();
    const image = await deposit(803);
    const green = colourIds[1] ?? "";
    await admin()
      .patch(`${PRODUCTS}/${id}/colours/${green}/media`)
      .send({ images: [image] })
      .expect(204);

    await admin()
      .patch(`${PRODUCTS}/${id}/axes`)
      .send({ sizeChartId: chartId, colourIds: [colourIds[0]], formats: [] })
      .expect(204);

    expect((await read(id)).media.colours).toEqual([]);
    const carriers = await admin().get(`${MEDIA}/carriers`).query({ url: image }).expect(200);
    expect(jsonBody<readonly unknown[]>(carriers)).toHaveLength(1);
    await admin()
      .patch(`${PRODUCTS}/${id}/colours/${green}/media`)
      .send({ images: [] })
      .expect(409);
  });

  it("le remplacement à la médiathèque repointe la galerie du produit", async () => {
    const { id } = await tee();
    const [before, after] = [await deposit(804), await deposit(805)];
    await admin()
      .patch(`${PRODUCTS}/${id}/gallery`)
      .send({ images: [before, after] })
      .expect(204);

    await admin()
      .post(`${MEDIA}/replace`)
      .set(INTENT_KEY, freshIntent())
      .send({ from: before, to: after })
      .expect(204);

    expect((await read(id)).media.gallery).toEqual([after]);
  });
});

describe("Folie Shop — les gestes de présentation, gardés et journalisés", () => {
  it("refuse tout geste sur un produit archivé (409) ; chaque geste au journal", async () => {
    const { id } = await tee();
    const image = await deposit(806);
    await admin().patch(`${PRODUCTS}/${id}/garment`).send(GARMENT).expect(204);
    await admin().patch(`${PRODUCTS}/${id}/fit`).send({ fit: "fitted", model: null }).expect(204);
    await admin()
      .patch(`${PRODUCTS}/${id}/gallery`)
      .send({ images: [image] })
      .expect(204);
    await admin().post(`${PRODUCTS}/${id}/archive`).expect(204);

    await admin().patch(`${PRODUCTS}/${id}/fit`).send({ fit: null, model: null }).expect(409);
    await admin().patch(`${PRODUCTS}/${id}/gallery`).send({ images: [] }).expect(409);

    const facts = await ctx.prisma.activityEvent.findMany({
      where: { subjectId: id, type: { contains: "_changed" } },
      orderBy: { occurredAt: "asc" },
    });
    expect(facts.map((fact) => fact.type)).toEqual([
      "folie_shop_product.garment_changed",
      "folie_shop_product.fit_changed",
      "folie_shop_product.gallery_changed",
    ]);
  });

  it("refuse en 403 un membre sans le droit du catalogue Folie Shop", async () => {
    const { id, colourIds } = await tee();
    await admin()
      .post("/admin/staff-roles")
      .send({
        key: "comptoir-seul",
        label: "Comptoir seul",
        grants: [{ resource: "handover_counter", action: "read" }],
      })
      .expect(201);
    const counter = await staffWithRole(ctx, "comptoir-fiche", "comptoir-seul");

    await counter.agent.patch(`${PRODUCTS}/${id}/garment`).send(GARMENT).expect(403);
    await counter.agent.patch(`${PRODUCTS}/${id}/fit`).send({ fit: null, model: null }).expect(403);
    await counter.agent.patch(`${PRODUCTS}/${id}/gallery`).send({ images: [] }).expect(403);
    await counter.agent
      .patch(`${PRODUCTS}/${id}/colours/${colourIds[0] ?? ""}/media`)
      .send({ images: [] })
      .expect(403);
    await counter.agent.get("/folie-shop/admin/garment-vocabulary").expect(403);
  });
});
