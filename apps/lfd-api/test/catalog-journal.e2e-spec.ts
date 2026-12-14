/**
 * E2E : **les décisions de catalogue entrent au journal**, dans la transaction
 * du geste (plan `documentation/journalisation/plan-journal-d-activite.md`,
 * lot 1, tranche (b), 2026-09-19).
 *
 * Ce que seule cette suite prouve : le fait est écrit dans la VRAIE table, sous
 * le VRAI auteur (la fiche staff résolue par le garde, jamais le `sub`) ; un
 * geste sans effet n'écrit rien ; et un journal qui refuse d'écrire annule le
 * geste. La panne est posée comme dans `order-waivers-journal` : une
 * contrainte SQL qui refuse précisément le fait attendu.
 */
import { CATALOG_SNAPSHOT_VERSION, type CatalogSnapshot } from "@lfd/catalog-sync";

import { AdminTokenVerifier } from "../src/platform/auth/admin-token.verifier.js";
import { deliverAsFacts } from "./catalog-facts-delivery.js";
import {
  bootstrapE2e,
  daysAgo,
  E2E_STAFF_ID,
  E2E_STAFF_SUB,
  type E2eContext,
} from "./e2e-harness.js";

const stubAdminVerifier = {
  verify: (): Promise<{ subject: string; scopes: string[] }> =>
    Promise.resolve({ subject: E2E_STAFF_SUB, scopes: [] }),
};

const REFUSAL = "e2e_journal_catalogue_en_panne";
const SKU = "VIE-001-1";
const ITEM = `/admin/catalog/${SKU}`;
const PIM_PRICE = 210_000;
/** Un ancien prix décidé, d'avant le lot D — il ne vit plus que dans l'historique. */
const NEGOTIATED = 190_000;
/** Un instant passé, calculé UNE fois ; aucune règle ne le compare à l'horloge. */
const RECEIVED = daysAgo(1);

let ctx: E2eContext;

beforeAll(async () => {
  ctx = await bootstrapE2e({
    overrides: [{ token: AdminTokenVerifier, value: stubAdminVerifier }],
  });
});

afterAll(async () => {
  await repairJournal();
  await ctx.close();
});

beforeEach(async () => {
  await ctx.reset();
  await repairJournal();
  await sell(snapshot(["VIE-001"]));
});

const staff = (): ReturnType<E2eContext["asSub"]> => ctx.asSub(E2E_STAFF_SUB);

function snapshot(skus: readonly string[]): CatalogSnapshot {
  return {
    version: CATALOG_SNAPSHOT_VERSION,
    generatedAt: RECEIVED,
    categories: [
      {
        id: "c_vie",
        name: "Viennoiseries",
        slug: "viennoiseries",
        parentId: null,
        position: 0,
        vatRatePercent: 5.5,
      },
    ],
    products: skus.map((sku) => ({
      id: `p_${sku}`,
      sku,
      name: `Produit ${sku}`,
      categoryId: "c_vie",
      kind: "daily" as const,
      variants: [
        {
          id: `var_${sku}`,
          sku: `${sku}-1`,
          name: `Article ${sku}`,
          priceMillicents: PIM_PRICE,
          weightGrams: 80,
          isDefault: true,
          position: 0,
          vatRatePercent: 5.5,
          publicTtcCents: 250,
          proPricePerKgMillicents: null,
          publicPricePerKgTtcCents: null,
          saleUnit: "piece",
          weightMinGrams: null,
          weightStepGrams: null,
          minQuantities: { pro: null, public: null },
          orderMultiples: { pro: null, public: null },
          publicByContext: { takeaway: { vatRatePercent: 5.5, htMillicents: 236_967 } },
          allergens: null,
          allergenLabels: null,
          mayContain: null,
          allergensPrecautionary: false,
          allergenTexts: null,
          customRecipe: false,
          optionGroups: [],
        },
      ],
      note: null,
      image: null,
      thumbnail: null,
      operationOnly: false,
      requiresCold: false,
      productName: null,
    })),
    orderTimeLimits: [],
    operations: [],
  };
}

/** Met le miroir dans un état connu, par le chemin direct du référentiel. */
async function sell(delivered: CatalogSnapshot): Promise<void> {
  await deliverAsFacts(ctx, delivered);
}

/** Le journal refuse d'écrire CE type de fait — une panne d'append, la vraie. */
async function breakJournal(type: string): Promise<void> {
  await ctx.prisma.$executeRawUnsafe(
    `ALTER TABLE growth.activity_events
       ADD CONSTRAINT ${REFUSAL} CHECK (type <> '${type}') NOT VALID`,
  );
}

async function repairJournal(): Promise<void> {
  await ctx.prisma.$executeRawUnsafe(
    `ALTER TABLE growth.activity_events DROP CONSTRAINT IF EXISTS ${REFUSAL}`,
  );
}

async function facts(type: string) {
  return ctx.prisma.activityEvent.findMany({
    where: { type },
    orderBy: { id: "asc" },
    select: { subjectType: true, subjectId: true, actorType: true, actorId: true, payload: true },
  });
}

/** Ce que l'article porte de décidé — `null` quand rien ne l'est. */
function decision() {
  return ctx.prisma.catalogItemOverride.findUnique({ where: { sku: SKU } });
}

const byStaff = { subjectType: "catalog_item", subjectId: SKU, actorType: "staff" } as const;
/** Le nom de l'article livré par le référentiel, que chaque fait fige (lot B). */
const ARTICLE = "Article VIE-001";

/**
 * D5 et D6 du plan des phrases : le fait dit le nom de l'article AU MOMENT du
 * geste. Un article que le référentiel renomme ensuite garde son ancien nom
 * sur la ligne déjà écrite.
 */
describe("le nom du moment", () => {
  it("un article renommé depuis se lit sous l'ancien nom sur la ligne d'avant", async () => {
    await staff().put(`${ITEM}/masking`).send({ audience: "pro", hidden: true }).expect(204);

    const renamed = snapshot(["VIE-001"]);
    await sell({
      ...renamed,
      products: renamed.products.map((product) => ({
        ...product,
        variants: product.variants.map((variant) => ({ ...variant, name: "Croissant pur beurre" })),
      })),
    });
    await staff().put(`${ITEM}/masking`).send({ audience: "pro", hidden: false }).expect(204);

    expect((await facts("catalog_item.hidden")).map((fact) => fact.payload)).toMatchObject([
      { subjectLabel: ARTICLE },
    ]);
    expect((await facts("catalog_item.shown")).map((fact) => fact.payload)).toMatchObject([
      { subjectLabel: "Croissant pur beurre" },
    ]);
  });
});

/**
 * **Le retraçage du prix** (lot D de `plan-catalogue-synchronise-par-audience.md`,
 * 2026-10-15) : un fait quand il écrit, rien quand il n'a rien à écrire, et
 * aucune ligne d'historique si le journal refuse.
 */
describe("le retraçage du prix du référentiel", () => {
  /** Une dernière trace qui n'est plus le prix servi — un ancien prix décidé. */
  async function staleTrace(): Promise<void> {
    await ctx.prisma.catalogPriceHistory.create({
      data: {
        id: "ph_ancien_prix_decide",
        sku: SKU,
        productSku: "VIE-001",
        priceMillicents: NEGOTIATED,
        vatRatePercent: 5.5,
        source: "b2b",
        recordedAt: new Date(),
      },
    });
  }

  it("journalise les SKU retracés, sous la fiche staff, une seule fois", async () => {
    await staleTrace();

    await staff().post("/admin/catalog/prices/retrace").expect(204);
    await staff().post("/admin/catalog/prices/retrace").expect(204);

    expect(await facts("catalog_price_history.retraced")).toEqual([
      {
        subjectType: "catalog_price_history",
        subjectId: "catalog",
        actorType: "staff",
        actorId: E2E_STAFF_ID,
        payload: { skus: [SKU] },
      },
    ]);
  });

  it("n'écrit aucun fait quand rien n'est à retracer", async () => {
    await staff().post("/admin/catalog/prices/retrace").expect(204);

    expect(await facts("catalog_price_history.retraced")).toEqual([]);
  });

  it("ANNULE le retraçage quand le journal refuse d'écrire — l'historique reste", async () => {
    await staleTrace();
    const before = await ctx.prisma.catalogPriceHistory.count({ where: { sku: SKU } });
    await breakJournal("catalog_price_history.retraced");

    const response = await staff().post("/admin/catalog/prices/retrace");

    expect(response.status).toBeGreaterThanOrEqual(500);
    expect(await ctx.prisma.catalogPriceHistory.count({ where: { sku: SKU } })).toBe(before);
  });
});

describe("la visibilité et la mise en avant", () => {
  it("masquer puis remettre en vente : deux faits, sous la fiche staff", async () => {
    await staff().put(`${ITEM}/masking`).send({ audience: "pro", hidden: true }).expect(204);
    await staff().put(`${ITEM}/masking`).send({ audience: "pro", hidden: false }).expect(204);

    const expected = {
      ...byStaff,
      actorId: E2E_STAFF_ID,
      payload: { subjectLabel: ARTICLE, sku: SKU },
    };
    expect(await facts("catalog_item.hidden")).toEqual([expected]);
    expect(await facts("catalog_item.shown")).toEqual([expected]);
  });

  it("masquer un article déjà masqué n'écrit pas un second fait", async () => {
    await staff().put(`${ITEM}/masking`).send({ audience: "pro", hidden: true }).expect(204);

    await staff().put(`${ITEM}/masking`).send({ audience: "pro", hidden: true }).expect(204);

    expect(await facts("catalog_item.hidden")).toHaveLength(1);
  });

  it("mettre en avant chez les pros puis retirer : deux faits pro, sous la fiche staff", async () => {
    await staff().put(`${ITEM}/featured`).send({ audience: "pro", featured: true }).expect(204);
    await staff().put(`${ITEM}/featured`).send({ audience: "pro", featured: false }).expect(204);

    const expected = {
      ...byStaff,
      actorId: E2E_STAFF_ID,
      payload: { subjectLabel: ARTICLE, sku: SKU },
    };
    expect(await facts("catalog_item.featured_pro")).toEqual([expected]);
    expect(await facts("catalog_item.unfeatured_pro")).toEqual([expected]);
    expect(await facts("catalog_item.featured_public")).toEqual([]);
  });

  it("ANNULE le masquage quand le journal refuse d'écrire", async () => {
    await breakJournal("catalog_item.hidden");

    const response = await staff().put(`${ITEM}/masking`).send({ audience: "pro", hidden: true });

    expect(response.status).toBeGreaterThanOrEqual(500);
    expect(await decision()).toBeNull();
  });

  it("ANNULE la mise en avant quand le journal refuse d'écrire", async () => {
    await breakJournal("catalog_item.featured_public");

    const response = await staff()
      .put(`${ITEM}/featured`)
      .send({ audience: "public", featured: true });

    expect(response.status).toBeGreaterThanOrEqual(500);
    expect(await decision()).toBeNull();
  });
});
