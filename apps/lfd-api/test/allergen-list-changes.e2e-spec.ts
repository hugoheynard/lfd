/**
 * E2E de **ce que change une modification de la liste des allergènes**
 * (`documentation/pim/plan-les-allergenes-sortent-du-referentiel.md`, § 5.2) :
 * chaque geste qui touche une ligne existante réémet les fiches vers la
 * boutique, inscrit son fait et fait avancer le numéro du référentiel ; une
 * création ne réémet rien, un geste rejoué non plus.
 */
import { AdminTokenVerifier } from "../src/platform/auth/admin-token.verifier.js";
import { OutboxRelayTrigger } from "../src/platform/outbox/outbox-relay-trigger.js";
import { anActiveFiche, SILENT_TRIGGER } from "./catalog-facts-scene.js";
import { bootstrapE2e, E2E_STAFF_SUB, jsonBody, type E2eContext } from "./e2e-harness.js";

const ALLERGENS = "/pim/allergens";
const PRODUCT_CHANGED = "pim.catalog_product_changed";

let ctx: E2eContext;

beforeAll(async () => {
  ctx = await bootstrapE2e({
    overrides: [
      {
        token: AdminTokenVerifier,
        value: { verify: () => Promise.resolve({ subject: E2E_STAFF_SUB, scopes: [] }) },
      },
      { token: OutboxRelayTrigger, value: SILENT_TRIGGER },
    ],
  });
});
afterAll(async () => {
  await ctx.close();
});
beforeEach(async () => {
  await ctx.reset();
});

const staff = () => ctx.asSub(E2E_STAFF_SUB);

/** Combien de fiches sont parties vers la boutique, et où en est le numéro du référentiel. */
async function counters(): Promise<{ emitted: number; version: number }> {
  const [emitted, version] = await Promise.all([
    ctx.prisma.outboxMessage.count({ where: { type: PRODUCT_CHANGED } }),
    ctx.prisma.pimChange.count(),
  ]);
  return { emitted, version };
}

/** Ce qu'un geste fait partir : le nombre de fiches émises, et si le numéro a bougé. */
async function effectOf(gesture: () => Promise<unknown>) {
  const before = await counters();
  await gesture();
  const after = await counters();
  return { emitted: after.emitted - before.emitted, moved: after.version > before.version };
}

async function factTypes(subjectId: string): Promise<string[]> {
  const rows = await ctx.prisma.activityEvent.findMany({
    where: { subjectId },
    orderBy: { occurredAt: "asc" },
    select: { type: true },
  });
  return rows.map(({ type }) => type);
}

describe("la liste des allergènes change", () => {
  it("les sept gestes réémettent chaque fiche une fois ; les créations et les rejeux, jamais", async () => {
    await anActiveFiche(staff, "Pain", "both", ["SH"]);

    let category = "";
    let entry = "";
    const created = await effectOf(async () => {
      category = jsonBody<{ id: string }>(
        await staff()
          .post(`${ALLERGENS}/categories`)
          .send({ key: "exotiques", name: { fr: "Exotiques" }, position: 100 })
          .expect(201),
      ).id;
      entry = jsonBody<{ id: string }>(
        await staff()
          .post(`${ALLERGENS}/entries`)
          .send({ code: "X-SOUCHET", name: { fr: "Souchet" }, categoryId: category })
          .expect(201),
      ).id;
    });
    expect(created).toEqual({ emitted: 0, moved: true });

    const put = (path: string, body: object = {}) => {
      return () => staff().put(`${ALLERGENS}/${path}`).send(body).expect(200);
    };
    const gestures = [
      put(`categories/${category}/name`, { name: { fr: "Fruits exotiques" } }),
      put(`categories/${category}/position`, { position: 101 }),
      put(`entries/${entry}`, { name: { fr: "Souchet sec" } }),
      put(`entries/${entry}/archive`),
      put(`categories/${category}/archive`),
      put(`categories/${category}/restore`),
      put(`entries/${entry}/restore`),
    ];
    for (const gesture of gestures) {
      expect(await effectOf(gesture)).toEqual({ emitted: 1, moved: true });
      // Rejoué à l'identique : ni écriture, ni réémission.
      expect(await effectOf(gesture)).toEqual({ emitted: 0, moved: false });
    }

    expect(await factTypes(category)).toEqual([
      "allergen_category.created",
      "allergen_category.renamed",
      "allergen_category.reordered",
      "allergen_category.archived",
      "allergen_category.restored",
    ]);
    expect(await factTypes(entry)).toEqual([
      "allergen_entry.created",
      "allergen_entry.updated",
      "allergen_entry.archived",
      "allergen_entry.restored",
    ]);
  });

  it("une ligne officielle refusée ne réémet rien, et son refus garde son code", async () => {
    await anActiveFiche(staff, "Pain", "both", ["SH"]);
    const official = await ctx.prisma.allergenEntry.findUniqueOrThrow({ where: { code: "SH" } });
    const refused = await effectOf(async () => {
      const response = await staff().put(`${ALLERGENS}/entries/${official.id}/archive`).expect(409);
      expect(response.body).toMatchObject({ code: "catalogue.allergen_entry.official_locked" });
    });
    expect(refused).toEqual({ emitted: 0, moved: false });
  });
});
