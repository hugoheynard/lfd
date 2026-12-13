/**
 * E2E des **catégories de la Folie Shop**, sous `/folie-shop/admin/categories`
 * (`documentation/folie-shop/plan-catalogue.md`, § 5.3, § 5.7, § 5.9, lot C3).
 *
 * Ce que ces e2e éprouvent et qu'aucun test unitaire ne peut prouver : l'arbre
 * se relit rangé à travers la vraie table ; la chaîne des ancêtres est lue en
 * base et refuse une boucle ; l'unicité d'une adresse tient en base quand deux
 * saisies se croisent, et une adresse ancienne ou supprimée n'est jamais
 * reprise ; la route est gardée par le droit `folie_shop_catalogue` ; chaque
 * geste laisse son fait au journal.
 */
import { bootstrapE2e, E2E_STAFF_SUB, jsonBody, type E2eContext } from "./e2e-harness.js";
import { staffWithRole } from "./delivery-driver-scene.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";

const CATEGORIES = "/folie-shop/admin/categories";

/** Assez de paires croisées en même temps pour que la course se produise sans verrou. */
const CROSSED_PAIRS = 8;

const TEXTILE = {
  requiredAxes: ["size", "colour"],
  requiresComposition: true,
  defaultParcel: { lengthMm: 300, widthMm: 250, heightMm: 20, weightGrams: 180 },
};

interface CategoryNode {
  readonly id: string;
  readonly name: Record<string, string>;
  readonly parentId: string | null;
  readonly slug: string;
  readonly formerSlugs: readonly string[];
  readonly rank: number;
  readonly status: string;
  readonly children: readonly CategoryNode[];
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

function declareBody(fr: string, slug: string, parentId: string | null) {
  return { name: { fr }, parentId, slug, template: TEXTILE };
}

async function declare(fr: string, slug: string, parentId: string | null = null): Promise<string> {
  const response = await admin()
    .post(CATEGORIES)
    .set(INTENT_KEY, freshIntent())
    .send(declareBody(fr, slug, parentId))
    .expect(201);
  return jsonBody<{ id: string }>(response).id;
}

async function listTree(status = "active"): Promise<CategoryNode[]> {
  return jsonBody<CategoryNode[]>(await admin().get(`${CATEGORIES}?status=${status}`).expect(200));
}

function shapeOf(nodes: readonly CategoryNode[]): unknown[] {
  return nodes.map((node) => [node.slug, shapeOf(node.children)]);
}

async function journalTypes(): Promise<string[]> {
  const rows = await ctx.prisma.activityEvent.findMany({
    where: { type: { startsWith: "folie_shop_category." } },
    orderBy: { occurredAt: "asc" },
  });
  return rows.map((row) => row.type);
}

/** textile ⊃ enfant ⊃ bodies, et mugs à la racine. */
async function threeLevels() {
  const textile = await declare("Textile", "textile");
  const kids = await declare("Enfant", "enfant", textile);
  const bodies = await declare("Bodies", "bodies", kids);
  const mugs = await declare("Mugs", "mugs");
  return { textile, kids, bodies, mugs };
}

describe("Folie Shop — l'arbre des catégories", () => {
  it("relit un arbre à trois niveaux, rangé par rang puis par nom", async () => {
    const { textile, mugs } = await threeLevels();
    await declare("Adulte", "adulte", textile);
    await admin().patch(`${CATEGORIES}/${mugs}/rank`).send({ rank: 0 }).expect(204);
    await admin().patch(`${CATEGORIES}/${textile}/rank`).send({ rank: 1 }).expect(204);

    expect(shapeOf(await listTree())).toEqual([
      ["mugs", []],
      [
        "textile",
        [
          ["adulte", []],
          ["enfant", [["bodies", []]]],
        ],
      ],
    ]);
  });

  it("refuse en 409 un déplacement qui ferait une boucle, et en 400 un rang négatif", async () => {
    const { textile, bodies } = await threeLevels();

    const cycle = await admin()
      .patch(`${CATEGORIES}/${textile}/parent`)
      .send({ parentId: bodies })
      .expect(409);
    expect(JSON.stringify(cycle.body)).toContain("l'une de ses sous-catégories");
    await admin().patch(`${CATEGORIES}/${textile}/parent`).send({ parentId: textile }).expect(409);
    await admin().patch(`${CATEGORIES}/${bodies}/rank`).send({ rank: -1 }).expect(400);

    await admin().patch(`${CATEGORIES}/${bodies}/parent`).send({ parentId: null }).expect(204);
    const moved = (await listTree()).map((node) => node.slug);
    expect(moved).toContain("bodies");
  });

  /** Régression : deux déplacements croisés simultanés passaient tous deux, et l'arbre bouclait. */
  it("deux déplacements croisés simultanés : un seul réussit, l'arbre reste sans boucle", async () => {
    const pairs = await Promise.all(
      Array.from({ length: CROSSED_PAIRS }, async (_, n) => ({
        a: await declare(`Hauts ${String(n)}`, `hauts-${String(n)}`),
        b: await declare(`Bas ${String(n)}`, `bas-${String(n)}`),
      })),
    );

    const outcomes = await Promise.all(
      pairs.map(async ({ a, b }) => {
        const [aUnderB, bUnderA] = await Promise.all([
          admin().patch(`${CATEGORIES}/${a}/parent`).send({ parentId: b }),
          admin().patch(`${CATEGORIES}/${b}/parent`).send({ parentId: a }),
        ]);
        return [aUnderB.status, bUnderA.status].sort();
      }),
    );

    expect(outcomes).toEqual(pairs.map(() => [204, 409]));
    const roots = await listTree();
    expect(roots).toHaveLength(CROSSED_PAIRS);
    expect(roots.every((root) => root.children.length === 1)).toBe(true);
  });

  it("archive de la feuille à la racine, restaure dans l'ordre, supprime sans détruire", async () => {
    const { textile, kids, bodies } = await threeLevels();

    const refused = await admin().post(`${CATEGORIES}/${kids}/archive`).expect(409);
    expect(JSON.stringify(refused.body)).toContain("sous-catégorie(s) en service");
    await admin().post(`${CATEGORIES}/${bodies}/archive`).expect(204);
    await admin().post(`${CATEGORIES}/${kids}/archive`).expect(204);
    expect(shapeOf(await listTree("archived"))).toEqual([["enfant", [["bodies", []]]]]);

    await admin().post(`${CATEGORIES}/${textile}/archive`).expect(204);
    await admin().post(`${CATEGORIES}/${bodies}/restore`).expect(409);
    await admin().post(`${CATEGORIES}/${bodies}/delete`).expect(204);
    await admin().get(`${CATEGORIES}/${bodies}`).expect(404);
    expect(await ctx.prisma.folieShopCategory.findUnique({ where: { id: bodies } })).toMatchObject({
      status: "deleted",
    });

    await admin().post(`${CATEGORIES}/${textile}/restore`).expect(204);
    await admin().post(`${CATEGORIES}/${kids}/restore`).expect(204);
    expect(shapeOf(await listTree())).toEqual([
      ["mugs", []],
      ["textile", [["enfant", []]]],
    ]);
  });
});

describe("Folie Shop — l'adresse d'une catégorie", () => {
  it("garde l'ancienne adresse, et ne la laisse jamais reprendre, même supprimée", async () => {
    const { mugs } = await threeLevels();

    await admin().patch(`${CATEGORIES}/${mugs}/slug`).send({ slug: "tasses" }).expect(204);
    const read = jsonBody<CategoryNode>(await admin().get(`${CATEGORIES}/${mugs}`).expect(200));
    expect(read).toMatchObject({ slug: "tasses", formerSlugs: ["mugs"] });

    const former = await admin()
      .post(CATEGORIES)
      .set(INTENT_KEY, freshIntent())
      .send(declareBody("Mugs bis", "mugs", null))
      .expect(409);
    expect(JSON.stringify(former.body)).toContain("ancienne adresse");

    await admin().post(`${CATEGORIES}/${mugs}/archive`).expect(204);
    await admin().post(`${CATEGORIES}/${mugs}/delete`).expect(204);
    await admin()
      .post(CATEGORIES)
      .set(INTENT_KEY, freshIntent())
      .send(declareBody("Tasses", "tasses", null))
      .expect(409);
    expect(await ctx.prisma.folieShopCategorySlug.count()).toBe(5);
  });

  it("tient l'unicité en base quand deux saisies de la même adresse se croisent", async () => {
    const attempts = await Promise.all(
      [0, 1, 2, 3].map((n) =>
        admin()
          .post(CATEGORIES)
          .set(INTENT_KEY, freshIntent())
          .send(declareBody(`Casquettes ${String(n)}`, "casquettes", null)),
      ),
    );

    expect(attempts.map((r) => r.status).sort()).toEqual([201, 409, 409, 409]);
    expect(await ctx.prisma.folieShopCategory.count()).toBe(1);
    expect(await journalTypes()).toEqual(["folie_shop_category.declared"]);
  });

  it("refuse en 400 une adresse mal écrite et un axe inconnu", async () => {
    await admin()
      .post(CATEGORIES)
      .set(INTENT_KEY, freshIntent())
      .send(declareBody("Mugs", "Mugs!", null))
      .expect(400);
    await admin()
      .post(CATEGORIES)
      .set(INTENT_KEY, freshIntent())
      .send({ ...declareBody("Mugs", "mugs", null), template: { ...TEXTILE, requiredAxes: ["x"] } })
      .expect(400);
  });
});

describe("Folie Shop — le journal et le mur du droit", () => {
  it("journalise chaque geste, dans l'ordre", async () => {
    const id = await declare("Textile", "textile");
    await admin()
      .patch(`${CATEGORIES}/${id}/name`)
      .send({ name: { fr: "Vêtements" } })
      .expect(204);
    await admin()
      .patch(`${CATEGORIES}/${id}/template`)
      .send({ template: { ...TEXTILE, defaultParcel: null } })
      .expect(204);
    await admin().patch(`${CATEGORIES}/${id}/rank`).send({ rank: 2 }).expect(204);
    await admin().patch(`${CATEGORIES}/${id}/slug`).send({ slug: "vetements" }).expect(204);
    await admin()
      .patch(`${CATEGORIES}/${id}/seo`)
      .send({ title: { fr: "Vêtements bio" }, description: null })
      .expect(204);
    await admin().post(`${CATEGORIES}/${id}/archive`).expect(204);
    await admin().post(`${CATEGORIES}/${id}/restore`).expect(204);

    expect(await journalTypes()).toEqual([
      "folie_shop_category.declared",
      "folie_shop_category.renamed",
      "folie_shop_category.template_changed",
      "folie_shop_category.rank_changed",
      "folie_shop_category.slug_changed",
      "folie_shop_category.seo_changed",
      "folie_shop_category.archived",
      "folie_shop_category.restored",
    ]);
  });

  it("refuse en 403 un membre sans le droit du catalogue Folie Shop", async () => {
    const id = await declare("Mugs", "mugs");
    await admin()
      .post("/admin/staff-roles")
      .send({
        key: "comptoir-seul",
        label: "Comptoir seul",
        grants: [{ resource: "handover_counter", action: "read" }],
      })
      .expect(201);
    const counter = await staffWithRole(ctx, "comptoir-categories", "comptoir-seul");

    await counter.agent.get(CATEGORIES).expect(403);
    await counter.agent.get(`${CATEGORIES}/${id}`).expect(403);
    await counter.agent.post(`${CATEGORIES}/${id}/archive`).expect(403);
    await counter.agent
      .post(CATEGORIES)
      .set(INTENT_KEY, freshIntent())
      .send(declareBody("Tasses", "tasses", null))
      .expect(403);
  });
});
