/**
 * E2E — **les photos propres d'une déclinaison**, du référentiel à l'article
 * vendu (`documentation/catalogue/les-declinaisons.md`, « Les photos »).
 *
 * Ce que seul ce niveau prouve : deux faits écrivent les mêmes colonnes en
 * boutique, et aucun des deux n'efface la photo d'une déclinaison ; la
 * médiathèque compte cette photo parmi les images affichées, contre le vrai SQL.
 */
import { AdminTokenVerifier } from "../src/platform/auth/admin-token.verifier.js";
import { MediaStore } from "../src/platform/storage/media-store.js";
import { anActiveFiche, relayAll, type Fiche } from "./catalog-facts-scene.js";
import { bootstrapE2e, E2E_STAFF_SUB, jsonBody, type E2eContext } from "./e2e-harness.js";
import { InMemoryMediaStore } from "./in-memory-media-store.js";
import { freshIntent, INTENT_KEY } from "./intent-key.js";

const stubAdminVerifier = {
  verify: (token: string): Promise<{ subject: string; scopes: string[] }> =>
    Promise.resolve({ subject: token, scopes: [] }),
};

const PRODUCTS = "/pim/catalogue/products";
const MEDIA = "/media";

let ctx: E2eContext;
let width = 1000;

beforeAll(async () => {
  ctx = await bootstrapE2e({
    overrides: [
      { token: AdminTokenVerifier, value: stubAdminVerifier },
      { token: MediaStore, value: new InMemoryMediaStore() },
    ],
  });
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await ctx.reset();
});

const staff = (): ReturnType<E2eContext["http"]> => ctx.asSub(E2E_STAFF_SUB);

/** Un PNG minimal ; une largeur neuve à chaque appel fait une image neuve. */
async function deposit(): Promise<string> {
  width += 1;
  const png = Buffer.alloc(24);
  png.writeUInt32BE(0x89504e47, 0);
  png.writeUInt32BE(0x0d0a1a0a, 4);
  png.writeUInt32BE(width, 16);
  png.writeUInt32BE(600, 20);
  const response = await staff().post(MEDIA).attach("file", png, "image.png").expect(201);
  return jsonBody<{ url: string }>(response).url;
}

interface Visuals {
  readonly hero: { readonly url: string } | null;
  readonly thumbnail: { readonly url: string } | null;
}

interface Detail {
  readonly variants: readonly {
    readonly id: string;
    readonly sku: string;
    readonly ownVisuals: Visuals;
  }[];
}

async function variantOf(
  productId: string,
  variantId: string,
): Promise<Detail["variants"][number]> {
  const detail = jsonBody<Detail>(await staff().get(`${PRODUCTS}/${productId}`).expect(200));
  const found = detail.variants.find((variant) => variant.id === variantId);
  if (found === undefined) {
    throw new RangeError(`déclinaison absente : ${variantId}`);
  }
  return found;
}

interface Scene {
  readonly fiche: Fiche;
  readonly partId: string;
  readonly partSku: string;
  readonly hero: string;
  readonly tile: string;
}

const pricing = { priceCents: 450, weightGrams: null, proPriceHt: "3.80" };

async function price(scene: Pick<Scene, "fiche" | "partId">, priceCents: number): Promise<void> {
  await staff()
    .put(`${PRODUCTS}/${scene.fiche.id}/variants/${scene.partId}/pricing`)
    .send({ ...pricing, priceCents })
    .expect(200);
}

async function saveFicheMedia(ficheId: string, hero: string, tile: string): Promise<void> {
  await staff()
    .put(`${PRODUCTS}/${ficheId}/media`)
    .send({
      media: [
        { role: "hero", url: hero },
        { role: "thumbnail", url: tile },
      ],
    })
    .expect(200);
}

function putVisuals(scene: Scene, hero: string | null, thumbnail: string | null) {
  return staff()
    .put(`${PRODUCTS}/${scene.fiche.id}/variants/${scene.partId}/media`)
    .send({ hero, thumbnail });
}

/** Une fiche en vente, illustrée, et une seconde déclinaison en vente. */
async function twoVariants(): Promise<Scene> {
  const fiche = await anActiveFiche(staff, "Tarte", "both");
  const partId = jsonBody<{ id: string }>(
    await staff()
      .post(`${PRODUCTS}/${fiche.id}/variants`)
      .set(INTENT_KEY, freshIntent())
      .send({ name: { fr: "Part" } })
      .expect(201),
  ).id;
  await price({ fiche, partId }, pricing.priceCents);
  const [hero, tile] = [await deposit(), await deposit()];
  await saveFicheMedia(fiche.id, hero, tile);
  await relayAll(ctx);
  return { fiche, partId, partSku: (await variantOf(fiche.id, partId)).sku, hero, tile };
}

/** Ce que l'article vendu montre : ce que la boutique lit. */
async function shown(sku: string): Promise<readonly [string | null, string | null]> {
  const row = await ctx.prisma.catalogItem.findUniqueOrThrow({ where: { sku } });
  return [row.imageUrl, row.thumbnailUrl];
}

describe("les photos propres d'une déclinaison", () => {
  it("remplace usage par usage, sans toucher aux autres déclinaisons", async () => {
    const scene = await twoVariants();
    expect(await shown(scene.partSku)).toEqual([scene.hero, scene.tile]);
    const own = await deposit();

    await putVisuals(scene, null, own).expect(200);
    await relayAll(ctx);

    expect(await shown(scene.partSku)).toEqual([scene.hero, own]);
    expect(await shown(scene.fiche.variantSku)).toEqual([scene.hero, scene.tile]);
    // Relue par l'écran, à travers le cache de la fiche.
    const { ownVisuals } = await variantOf(scene.fiche.id, scene.partId);
    expect(ownVisuals.hero).toBeNull();
    expect(ownVisuals.thumbnail?.url).toBe(own);
  });

  it("🔴 survit à l'enregistrement des visuels de la fiche", async () => {
    const scene = await twoVariants();
    const own = await deposit();
    await putVisuals(scene, own, own).expect(200);
    const newHero = await deposit();

    await saveFicheMedia(scene.fiche.id, newHero, scene.tile);
    await relayAll(ctx);

    expect(await shown(scene.partSku)).toEqual([own, own]);
    expect(await shown(scene.fiche.variantSku)).toEqual([newHero, scene.tile]);
  });

  it("🔴 survit à l'enregistrement d'un prix", async () => {
    const scene = await twoVariants();
    const own = await deposit();
    await putVisuals(scene, own, own).expect(200);
    await relayAll(ctx);

    await price(scene, 500);
    await relayAll(ctx);

    expect(await shown(scene.partSku)).toEqual([own, own]);
  });

  it("rendue à la fiche, elle en reprend les photos en boutique", async () => {
    const scene = await twoVariants();
    const own = await deposit();
    await putVisuals(scene, own, own).expect(200);
    await relayAll(ctx);

    await putVisuals(scene, null, null).expect(200);
    await relayAll(ctx);

    expect(await shown(scene.partSku)).toEqual([scene.hero, scene.tile]);
    expect(await ctx.prisma.variantMedia.count()).toBe(0);
  });

  it("journalise le geste, et se tait quand rien ne change", async () => {
    const scene = await twoVariants();
    const own = await deposit();
    await putVisuals(scene, own, null).expect(200);
    await putVisuals(scene, own, null).expect(200);

    const facts = await ctx.prisma.activityEvent.findMany({
      where: { type: "product.variant_media_saved" },
    });
    expect(facts).toHaveLength(1);
    expect(facts[0]?.payload).toMatchObject({
      visuals: { from: { hero: null, thumbnail: null }, to: { hero: own, thumbnail: null } },
    });
  });

  it("détachée, la déclinaison emporte les photos qu'elle montrait", async () => {
    const scene = await twoVariants();
    const own = await deposit();
    await putVisuals(scene, null, own).expect(200);

    const bornId = jsonBody<{ id: string }>(
      await staff()
        .post(`${PRODUCTS}/${scene.fiche.id}/variants/${scene.partId}/detach`)
        .expect(201),
    ).id;

    const born = jsonBody<{ media: { role: string; url: string }[] }>(
      await staff().get(`${PRODUCTS}/${bornId}`).expect(200),
    );
    expect(born.media.map(({ role, url }) => [role, url])).toEqual([
      ["hero", scene.hero],
      ["thumbnail", own],
    ]);
  });
});

describe("les refus", () => {
  it("refuse une image absente de la médiathèque, et n'écrit rien", async () => {
    const scene = await twoVariants();
    const response = await putVisuals(scene, "https://ailleurs.test/x.jpg", null);
    expect(response.status).toBeGreaterThanOrEqual(400);
    expect(response.status).toBeLessThan(500);
    expect(await ctx.prisma.variantMedia.count()).toBe(0);
  });

  it("refuse une déclinaison inconnue", async () => {
    const scene = await twoVariants();
    await putVisuals({ ...scene, partId: "inconnue" }, null, null).expect(404);
  });

  it("la base refuse un usage que la boutique ne montre pas", async () => {
    const scene = await twoVariants();
    await expect(
      ctx.prisma.variantMedia.create({
        data: { variantId: scene.partId, role: "gallery", mediaUrl: scene.hero },
      }),
    ).rejects.toThrow();
  });
});

describe("la médiathèque connaît ces photos", () => {
  it("refuse de supprimer une image qu'une seule déclinaison montre, et nomme la fiche", async () => {
    const scene = await twoVariants();
    const own = await deposit();
    await putVisuals(scene, own, null).expect(200);

    await staff().delete(MEDIA).query({ url: own }).expect(409);
    const carriers = jsonBody<{ kind: string; id: string }[]>(
      await staff().get(`${MEDIA}/carriers`).query({ url: own }).expect(200),
    );
    expect(carriers).toEqual([expect.objectContaining({ kind: "product", id: scene.fiche.id })]);
  });

  it("remplacer l'image l'emmène jusqu'à l'article vendu", async () => {
    const scene = await twoVariants();
    const [from, to] = [await deposit(), await deposit()];
    await putVisuals(scene, from, null).expect(200);
    await relayAll(ctx);

    await staff()
      .post(`${MEDIA}/replace`)
      .set(INTENT_KEY, freshIntent())
      .send({ from, to })
      .expect(204);
    await relayAll(ctx);

    expect(await shown(scene.partSku)).toEqual([to, scene.tile]);
  });

  it("recadrer l'image recadre l'article vendu", async () => {
    const scene = await twoVariants();
    const own = await deposit();
    await putVisuals(scene, null, own).expect(200);
    await relayAll(ctx);

    await staff()
      .put(MEDIA)
      .send({ url: own, name: "", tags: [], focal: { x: 0.2, y: 0.8 } })
      .expect(200);
    await relayAll(ctx);

    const row = await ctx.prisma.catalogItem.findUniqueOrThrow({ where: { sku: scene.partSku } });
    expect([row.thumbnailUrl, row.thumbnailFocalX, row.thumbnailFocalY]).toEqual([own, 0.2, 0.8]);
  });
});
