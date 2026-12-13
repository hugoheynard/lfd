/**
 * E2E du **référentiel du catalogue de la Folie Shop** — grilles de tailles et
 * couleurs, sous `/folie-shop/admin/…` (`documentation/folie-shop/plan-catalogue.md`,
 * § 5.1, § 5.2, § 5.7, lot C2).
 *
 * Ce que ces e2e éprouvent et qu'aucun test unitaire ne peut prouver : les
 * routes sont montées sous le préfixe du bloc et gardées par le droit
 * `folie_shop_catalogue` ; les tailles se rangent et se relisent dans l'ordre
 * à travers la vraie table ; l'unicité du nom d'une couleur tient en base
 * quand deux saisies se croisent ; chaque geste laisse son fait au journal,
 * dans sa transaction.
 */
import { bootstrapE2e, E2E_STAFF_SUB, jsonBody, type E2eContext } from "./e2e-harness.js";
import { staffWithRole } from "./delivery-driver-scene.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";

const CHARTS = "/folie-shop/admin/size-charts";
const COLOURS = "/folie-shop/admin/colours";

interface SizeView {
  readonly id: string;
  readonly code: string;
  readonly retired: boolean;
  readonly measurements: readonly { readonly minMm: number; readonly maxMm: number }[];
}
interface SizeChartView {
  readonly id: string;
  readonly name: Record<string, string>;
  readonly status: string;
  readonly sizes: readonly SizeView[];
}
interface ColourView {
  readonly id: string;
  readonly name: Record<string, string>;
  readonly hex: string;
  readonly status: string;
}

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

const admin = () => ctx.asSub(E2E_STAFF_SUB);

async function declareChart(): Promise<string> {
  const response = await admin()
    .post(CHARTS)
    .set(INTENT_KEY, freshIntent())
    .send({
      name: { fr: "Adulte", en: "Adult" },
      sizes: [{ code: "S" }, { code: "M" }, { code: "L" }],
    })
    .expect(201);
  return jsonBody<{ id: string }>(response).id;
}

async function readChart(id: string): Promise<SizeChartView> {
  return jsonBody<SizeChartView>(await admin().get(`${CHARTS}/${id}`).expect(200));
}

async function declareColour(fr: string, hex: string): Promise<string> {
  const response = await admin().post(COLOURS).send({ name: { fr }, hex }).expect(201);
  return jsonBody<{ id: string }>(response).id;
}

async function journalTypes(prefix: string): Promise<string[]> {
  const rows = await ctx.prisma.activityEvent.findMany({
    where: { type: { startsWith: prefix } },
    orderBy: { occurredAt: "asc" },
  });
  return rows.map((row) => row.type);
}

describe("Folie Shop — la grille de tailles", () => {
  it("parcourt le cycle complet d'une grille, et journalise chaque geste", async () => {
    const id = await declareChart();
    const charts = `${CHARTS}/${id}`;

    await admin().post(`${charts}/sizes`).send({ code: "XS", after: "S" }).expect(204);
    await admin()
      .patch(`${charts}/sizes/order`)
      .send({ codes: ["XS", "S", "M", "L"] })
      .expect(204);
    await admin().post(`${charts}/sizes/L/retire`).expect(204);
    await admin()
      .patch(`${charts}/sizes/M/measurements`)
      .send({ measurements: [{ name: { fr: "Tour de poitrine" }, minMm: 960, maxMm: 1000 }] })
      .expect(204);
    await admin()
      .patch(`${charts}/name`)
      .send({ name: { fr: "Adulte unisexe" } })
      .expect(204);

    const chart = await readChart(id);
    expect(chart.name).toEqual({ fr: "Adulte unisexe" });
    expect(chart.sizes.map((size) => [size.code, size.retired])).toEqual([
      ["XS", false],
      ["S", false],
      ["M", false],
      ["L", true],
    ]);
    expect(chart.sizes[2]?.measurements).toEqual([
      { name: { fr: "Tour de poitrine" }, minMm: 960, maxMm: 1000 },
    ]);

    await admin().post(`${charts}/archive`).expect(204);
    const archived = jsonBody<SizeChartView[]>(
      await admin().get(`${CHARTS}?status=archived`).expect(200),
    );
    expect(archived.map((c) => c.id)).toEqual([id]);
    expect(jsonBody<SizeChartView[]>(await admin().get(CHARTS).expect(200))).toEqual([]);

    await admin().post(`${charts}/restore`).expect(204);
    await admin().post(`${charts}/archive`).expect(204);
    await admin().post(`${charts}/delete`).expect(204);

    await admin().get(charts).expect(404);
    expect(
      jsonBody<SizeChartView[]>(await admin().get(`${CHARTS}?status=archived`).expect(200)),
    ).toEqual([]);
    // 🔴 Aucune ligne détruite : la grille et ses tailles restent en base.
    expect(await ctx.prisma.folieShopSizeChart.findUnique({ where: { id } })).toMatchObject({
      status: "deleted",
    });
    expect(await ctx.prisma.folieShopSize.count({ where: { sizeChartId: id } })).toBe(4);

    expect(await journalTypes("folie_shop_size_chart.")).toEqual([
      "folie_shop_size_chart.declared",
      "folie_shop_size_chart.size_added",
      "folie_shop_size_chart.sizes_reordered",
      "folie_shop_size_chart.size_retired",
      "folie_shop_size_chart.measurements_set",
      "folie_shop_size_chart.renamed",
      "folie_shop_size_chart.archived",
      "folie_shop_size_chart.restored",
      "folie_shop_size_chart.archived",
      "folie_shop_size_chart.deleted",
    ]);
  });

  it("rejouée avec la même clé d'intention, la déclaration ne crée qu'une grille", async () => {
    const key = freshIntent();
    const body = { name: { fr: "Bébé" }, sizes: [{ code: "3M" }] };
    const first = await admin().post(CHARTS).set(INTENT_KEY, key).send(body).expect(201);
    const replay = await admin().post(CHARTS).set(INTENT_KEY, key).send(body).expect(201);

    expect(jsonBody<{ id: string }>(replay).id).toBe(jsonBody<{ id: string }>(first).id);
    expect(await ctx.prisma.folieShopSizeChart.count()).toBe(1);
  });

  it("refuse en 409 une taille déjà présente, même retirée, et en 400 une grille vide", async () => {
    const id = await declareChart();
    await admin().post(`${CHARTS}/${id}/sizes/M/retire`).expect(204);

    const taken = await admin().post(`${CHARTS}/${id}/sizes`).send({ code: "m" }).expect(409);
    expect(JSON.stringify(taken.body)).toContain("restaurez-la");

    await admin()
      .post(CHARTS)
      .set(INTENT_KEY, freshIntent())
      .send({ name: { fr: "Vide" }, sizes: [] })
      .expect(400);
  });

  it("refuse en 400 un ordre qui n'est pas une permutation exacte", async () => {
    const id = await declareChart();

    await admin()
      .patch(`${CHARTS}/${id}/sizes/order`)
      .send({ codes: ["S", "M"] })
      .expect(400);
  });
});

describe("Folie Shop — la couleur", () => {
  it("parcourt le cycle complet d'une couleur, et libère son nom à la suppression", async () => {
    const id = await declareColour("Noir", "#1a1a1a");

    await admin()
      .patch(`${COLOURS}/${id}/name`)
      .send({ name: { fr: "Noir", en: "Black" } })
      .expect(204);
    await admin().patch(`${COLOURS}/${id}/hex`).send({ hex: "#000000" }).expect(204);
    expect(jsonBody<ColourView>(await admin().get(`${COLOURS}/${id}`).expect(200))).toEqual({
      id,
      name: { fr: "Noir", en: "Black" },
      hex: "#000000",
      status: "active",
    });

    await admin().post(`${COLOURS}/${id}/archive`).expect(204);
    await admin().post(`${COLOURS}/${id}/delete`).expect(204);
    await admin().get(`${COLOURS}/${id}`).expect(404);

    // Supprimée, elle n'occupe plus son nom.
    await declareColour("noir", "#111111");

    expect(await journalTypes("folie_shop_colour.")).toEqual([
      "folie_shop_colour.declared",
      "folie_shop_colour.renamed",
      "folie_shop_colour.hex_changed",
      "folie_shop_colour.archived",
      "folie_shop_colour.deleted",
      "folie_shop_colour.declared",
    ]);
  });

  it("refuse en 409 un nom déjà porté, casse et accents compris, en disant quoi faire", async () => {
    await declareColour("Écru", "#F0EAD6");

    const response = await admin()
      .post(COLOURS)
      .send({ name: { fr: "ECRU" }, hex: "#F0EAD6" })
      .expect(409);

    expect(JSON.stringify(response.body)).toContain(
      "La couleur « ECRU » existe déjà : modifiez-la plutôt que d'en créer une autre.",
    );
  });

  it("refuse en 400 une pastille mal formée", async () => {
    const response = await admin()
      .post(COLOURS)
      .send({ name: { fr: "Rouge" }, hex: "#12" })
      .expect(400);

    expect(JSON.stringify(response.body)).toContain("#RRGGBB");
  });

  it("refuse en 409 de supprimer une couleur en service", async () => {
    const id = await declareColour("Vert sapin", "#1B4D3E");

    await admin().post(`${COLOURS}/${id}/delete`).expect(409);
  });

  it("tient l'unicité en base quand deux saisies du même nom se croisent", async () => {
    const attempts = await Promise.all(
      [0, 1, 2, 3].map(() =>
        admin()
          .post(COLOURS)
          .send({ name: { fr: "Bleu nuit" }, hex: "#191970" }),
      ),
    );

    expect(attempts.map((r) => r.status).sort()).toEqual([201, 409, 409, 409]);
    expect(await ctx.prisma.folieShopColour.count()).toBe(1);
    expect(await journalTypes("folie_shop_colour.")).toEqual(["folie_shop_colour.declared"]);
  });
});

describe("Folie Shop — le mur du droit", () => {
  it("refuse en 403 un membre sans le droit du catalogue Folie Shop", async () => {
    const chartId = await declareChart();
    await admin()
      .post("/admin/staff-roles")
      .send({
        key: "comptoir-seul",
        label: "Comptoir seul",
        grants: [{ resource: "handover_counter", action: "read" }],
      })
      .expect(201);
    const counter = await staffWithRole(ctx, "comptoir-folie-shop", "comptoir-seul");

    await counter.agent.get(CHARTS).expect(403);
    await counter.agent.get(`${CHARTS}/${chartId}`).expect(403);
    await counter.agent.post(`${CHARTS}/${chartId}/archive`).expect(403);
    await counter.agent.get(COLOURS).expect(403);
    await counter.agent
      .post(COLOURS)
      .send({ name: { fr: "Rose" }, hex: "#FFC0CB" })
      .expect(403);
  });

  it("refuse en 403 l'écriture à qui n'a que la lecture", async () => {
    await admin()
      .post("/admin/staff-roles")
      .send({
        key: "catalogue-lecture",
        label: "Catalogue Folie Shop, lecture",
        grants: [{ resource: "folie_shop_catalogue", action: "read" }],
      })
      .expect(201);
    const reader = await staffWithRole(ctx, "lecteur-folie-shop", "catalogue-lecture");

    await reader.agent.get(COLOURS).expect(200);
    await reader.agent
      .post(COLOURS)
      .send({ name: { fr: "Rose" }, hex: "#FFC0CB" })
      .expect(403);
  });
});
