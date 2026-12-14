/**
 * E2E de **la collection elle-même** à la Folie Shop — fenêtre, adresse,
 * archivage, couverture, journal, droit (`documentation/folie-shop/plan-catalogue.md`,
 * § 5.7, § 5.9, § 5.11, lot C7). Ses produits : `folie-shop-collections`.
 *
 * Ce que ces e2e éprouvent : la base refuse une fenêtre à l'envers ; une
 * adresse n'est jamais reprise, même supprimée ; la couverture fait de la
 * collection un porteur de l'image à la médiathèque ; la route est gardée par
 * le droit `folie_shop_catalogue` ; chaque geste laisse son fait au journal.
 */
import { MediaStore } from "../src/platform/storage/media-store.js";
import { staffWithRole } from "./delivery-driver-scene.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, daysAgo, jsonBody, type E2eContext } from "./e2e-harness.js";
import { collectionScene, COLLECTIONS } from "./folie-shop-collection-scene.js";
import { InMemoryMediaStore } from "./in-memory-media-store.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";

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

const { admin, declare, mugs, read, order, add } = collectionScene(() => ctx);

describe("Folie Shop — la collection elle-même", () => {
  it("programme une fenêtre, refuse une fin avant le début (400), et la base aussi", async () => {
    const id = await declare("Capsule", "capsule");
    const startsAt = daysAgo(2);
    const endsAt = daysAgo(-5);

    await admin().patch(`${COLLECTIONS}/${id}/schedule`).send({ startsAt, endsAt }).expect(204);
    await admin()
      .patch(`${COLLECTIONS}/${id}/schedule`)
      .send({ startsAt: endsAt, endsAt: startsAt })
      .expect(400);
    expect((await read(id)).schedule).toEqual({ startsAt, endsAt });

    await expect(
      ctx.prisma.folieShopCollection.update({
        where: { id },
        data: { startsAt: new Date(endsAt), endsAt: new Date(startsAt) },
      }),
    ).rejects.toThrow();
  });

  it("garde l'ancienne adresse, et ne la laisse jamais reprendre, même supprimée", async () => {
    const id = await declare("Été", "ete");
    await admin().patch(`${COLLECTIONS}/${id}/slug`).send({ slug: "capsule-ete" }).expect(204);
    expect(await read(id)).toMatchObject({ slug: "capsule-ete", formerSlugs: ["ete"] });

    await admin()
      .post(COLLECTIONS)
      .set(INTENT_KEY, freshIntent())
      .send({ name: { fr: "Autre" }, slug: "ete" })
      .expect(409);
    await admin().post(`${COLLECTIONS}/${id}/archive`).expect(204);
    await admin().post(`${COLLECTIONS}/${id}/delete`).expect(204);
    await admin()
      .post(COLLECTIONS)
      .set(INTENT_KEY, freshIntent())
      .send({ name: { fr: "Autre" }, slug: "capsule-ete" })
      .expect(409);
    await admin()
      .post(COLLECTIONS)
      .set(INTENT_KEY, freshIntent())
      .send({ name: { fr: "Autre" }, slug: "Été !" })
      .expect(400);
  });

  it("archive, restaure, supprime depuis l'archive seulement, sans détruire la ligne", async () => {
    const [a = ""] = await mugs(1);
    const id = await declare("Noël", "noel");
    await add(id, a).expect(204);

    await admin().post(`${COLLECTIONS}/${id}/delete`).expect(409);
    await admin().post(`${COLLECTIONS}/${id}/archive`).expect(204);
    await admin().post(`${COLLECTIONS}/${id}/archive`).expect(204);
    await add(id, a).expect(409);
    const archived = jsonBody<{ id: string }[]>(
      await admin().get(`${COLLECTIONS}?status=archived`).expect(200),
    );
    expect(archived.map((row) => row.id)).toEqual([id]);
    await admin().post(`${COLLECTIONS}/${id}/restore`).expect(204);
    expect(await order(id)).toEqual([a]);

    await admin().post(`${COLLECTIONS}/${id}/archive`).expect(204);
    await admin().post(`${COLLECTIONS}/${id}/delete`).expect(204);
    await admin().get(`${COLLECTIONS}/${id}`).expect(404);
    await admin().post(`${COLLECTIONS}/${id}/delete`).expect(404);
    const row = await ctx.prisma.folieShopCollection.findUnique({ where: { id } });
    expect(row?.status).toBe("deleted");
  });

  it("pose une couverture déposée, refuse une inconnue, et se nomme porteur à la médiathèque", async () => {
    const id = await declare("Nouveautés", "nouveautes");
    const png = Buffer.alloc(24);
    png.writeUInt32BE(0x89504e47, 0);
    png.writeUInt32BE(0x0d0a1a0a, 4);
    png.writeUInt32BE(901, 16);
    png.writeUInt32BE(600, 20);
    const deposit = await admin().post("/media").attach("file", png, "couverture.png");
    expect(deposit.status).toBe(201);
    const image = jsonBody<{ url: string }>(deposit).url;

    await admin()
      .patch(`${COLLECTIONS}/${id}/cover`)
      .send({ url: "https://media.test/inconnue.webp" })
      .expect(404);
    await admin().patch(`${COLLECTIONS}/${id}/cover`).send({ url: image }).expect(204);

    expect((await read(id)).coverUrl).toBe(image);
    const carriers = await admin().get("/media/carriers").query({ url: image }).expect(200);
    expect(jsonBody<unknown>(carriers)).toEqual([
      { kind: "folie_shop_collection", id, label: "Nouveautés" },
    ]);
    expect((await admin().delete(`/media?url=${encodeURIComponent(image)}`)).status).toBe(409);
  });

  it("journalise chaque geste, dans l'ordre", async () => {
    const [a = ""] = await mugs(1);
    const id = await declare("Nouveautés", "nouveautes");
    await admin()
      .patch(`${COLLECTIONS}/${id}/name`)
      .send({ name: { fr: "Nouveau" } });
    await add(id, a).expect(204);
    await admin()
      .patch(`${COLLECTIONS}/${id}/seo`)
      .send({ title: { fr: "Les nouveautés" }, description: null })
      .expect(204);
    await admin().post(`${COLLECTIONS}/${id}/products/${a}/remove`).expect(204);
    await admin().post(`${COLLECTIONS}/${id}/archive`).expect(204);

    const rows = await ctx.prisma.activityEvent.findMany({
      where: { type: { startsWith: "folie_shop_collection." } },
      orderBy: { occurredAt: "asc" },
    });
    expect(rows.map((row) => row.type)).toEqual([
      "folie_shop_collection.declared",
      "folie_shop_collection.renamed",
      "folie_shop_collection.product_added",
      "folie_shop_collection.seo_changed",
      "folie_shop_collection.product_removed",
      "folie_shop_collection.archived",
    ]);
  });

  it("refuse en 403 un membre sans le droit du catalogue Folie Shop", async () => {
    const id = await declare("Nouveautés", "nouveautes");
    await admin()
      .post("/admin/staff-roles")
      .send({
        key: "comptoir-seul",
        label: "Comptoir seul",
        grants: [{ resource: "handover_counter", action: "read" }],
      })
      .expect(201);
    const counter = await staffWithRole(ctx, "comptoir-collections", "comptoir-seul");

    await counter.agent.get(COLLECTIONS).expect(403);
    await counter.agent.get(`${COLLECTIONS}/${id}`).expect(403);
    await counter.agent.post(`${COLLECTIONS}/${id}/archive`).expect(403);
    await counter.agent.post(`${COLLECTIONS}/${id}/products`).send({ productId: "x" }).expect(403);
  });
});
