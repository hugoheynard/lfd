/**
 * E2E des **familles d'activité** (`documentation/commandes/les-familles-d-activite.md`).
 *
 * Ce que seul le vrai Postgres prouve : la graine de la migration, le
 * remplacement d'un bloc dans une transaction, l'archivage d'une famille
 * retirée (jamais un effacement), son retour sous la même clé — et le mur
 * `b2b_growth`.
 */
import type { ActivityFamiliesView } from "@lfd/backoffice-contracts";

import { AdminTokenVerifier } from "../src/platform/auth/admin-token.verifier.js";
import { bootstrapE2e, jsonBody, type E2eContext } from "./e2e-harness.js";
import { staffWith, stubAdminVerifier } from "./operations-at-commerce-scene.js";

const FAMILIES = "/admin/activity-families";
const STAFF = "staff-e2e";

const SEEDED = [
  { id: "hospitality", label: "Hôtellerie", prefixes: ["55"] },
  { id: "restaurant", label: "Restauration", prefixes: ["561", "562"] },
  { id: "cafe_bar", label: "Café, bar", prefixes: ["5630"] },
  { id: "food_retail", label: "Commerce alimentaire", prefixes: ["4711", "472", "1071"] },
];

let ctx: E2eContext;

beforeAll(async () => {
  ctx = await bootstrapE2e({
    overrides: [{ token: AdminTokenVerifier, value: stubAdminVerifier }],
  });
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await ctx.reset();
});

async function replace(families: readonly object[]): Promise<ActivityFamiliesView> {
  return jsonBody<ActivityFamiliesView>(
    await ctx.asSub(STAFF).put(FAMILIES).send({ families }).expect(200),
  );
}

it("rend les quatre familles semées, dans l'ordre de l'écran", async () => {
  const view = jsonBody<ActivityFamiliesView>(await ctx.asSub(STAFF).get(FAMILIES).expect(200));
  expect(view).toEqual({ families: SEEDED });
});

it("remplace la liste d'un bloc, normalisée, et la rend relue", async () => {
  const view = await replace([
    { id: "cafe_bar", label: "Cafés", prefixes: ["56.30"] },
    { label: "Boulangerie", prefixes: ["10.71"] },
    { id: "restaurant", label: "Restauration", prefixes: ["56.1", "56.2"] },
  ]);
  expect(view.families.map((family) => [family.label, family.prefixes])).toEqual([
    ["Cafés", ["5630"]],
    ["Boulangerie", ["1071"]],
    ["Restauration", ["561", "562"]],
  ]);
  expect(view.families[0]?.id).toBe("cafe_bar");
  expect(view.families[1]?.id).toMatch(/^[0-9A-Z]{26}$/u);
  expect(jsonBody<ActivityFamiliesView>(await ctx.asSub(STAFF).get(FAMILIES).expect(200))).toEqual(
    view,
  );
});

it("rejoué, le même PUT pose le même état", async () => {
  const families = [{ label: "Boulangerie", prefixes: ["10.71"] }];
  const first = await replace(families);
  const second = await replace(families);
  expect(second).toEqual(first);
});

it("archive une famille retirée sans l'effacer, et la désarchive à son retour", async () => {
  await replace(SEEDED.filter((family) => family.id !== "hospitality"));
  const archived = await ctx.prisma.activityFamily.findUniqueOrThrow({
    where: { id: "hospitality" },
  });
  expect(archived.archivedAt).not.toBeNull();

  const view = await replace(SEEDED);
  expect(view).toEqual({ families: SEEDED });
  const back = await ctx.prisma.activityFamily.findUniqueOrThrow({ where: { id: "hospitality" } });
  expect(back.archivedAt).toBeNull();
});

it("refuse deux familles qui se recouvrent, en les nommant, et ne change rien", async () => {
  const refused = await ctx
    .asSub(STAFF)
    .put(FAMILIES)
    .send({
      families: [
        { id: "restaurant", label: "Restauration", prefixes: ["56"] },
        { label: "Cafés", prefixes: ["56.10"] },
      ],
    })
    .expect(400);
  expect(JSON.stringify(refused.body)).toContain("56 (Restauration) recouvre 5610 (Cafés)");
  expect(jsonBody<ActivityFamiliesView>(await ctx.asSub(STAFF).get(FAMILIES).expect(200))).toEqual({
    families: SEEDED,
  });
});

it("refuse une forme inattendue, et une clé réservée", async () => {
  await ctx
    .asSub(STAFF)
    .put(FAMILIES)
    .send({ families: [{ label: "A" }] })
    .expect(400);
  await ctx
    .asSub(STAFF)
    .put(FAMILIES)
    .send({ families: [{ id: "other", label: "Autre", prefixes: ["62"] }] })
    .expect(400);
});

it("se lit avec b2b_growth:read, s'écrit avec b2b_growth:write, et se ferme sinon", async () => {
  const reader = await staffWith(ctx, "familles-lecture", [
    { resource: "b2b_growth", action: "read" },
  ]);
  await ctx.asSub(reader).get(FAMILIES).expect(200);
  await ctx.asSub(reader).put(FAMILIES).send({ families: SEEDED }).expect(403);
  const outsider = await staffWith(ctx, "sans-croissance", [
    { resource: "b2b_orders", action: "read" },
  ]);
  await ctx.asSub(outsider).get(FAMILIES).expect(403);
});
