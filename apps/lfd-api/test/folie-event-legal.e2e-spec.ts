/**
 * E2E des **textes légaux de Folie Events** (`legal/les-textes-legaux.md`), sur le vrai
 * Postgres : le mur entre sociétés, un texte du site réservé à qui les gère toutes, une
 * version publiée que la base refuse de réécrire, et deux publications en même temps.
 */
import type { FolieEventLegalTextsView, FolieEventLegalTextView } from "@lfd/backoffice-contracts";
import type { FolieEventLegalVersionView } from "@lfd/folie-event-contracts";

import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, jsonBody, type E2eContext } from "./e2e-harness.js";
import { EVENT_ROOT, eventScene, MARIE_SUB } from "./folie-event-scene.js";

const LEGAL = `${EVENT_ROOT}/legal`;
const PUBLIC = "/folie-event/public/legal";

let ctx: E2eContext;
let arcs: string;
let isere: string;

beforeAll(async () => {
  ctx = await bootstrapE2e({ overrides: [ADMIN_VERIFIER_OVERRIDE] });
});
afterAll(async () => {
  await ctx.close();
});
beforeEach(async () => {
  await ctx.reset();
  ({ arcs, isere } = await eventScene(ctx));
  const marie = await ctx.prisma.staffUser.findFirstOrThrow({ where: { auth0Id: MARIE_SUB } });
  await ctx.prisma.staffPermissionOverride.create({
    data: {
      staffUserId: marie.id,
      resource: "folie_event_legal",
      action: "write",
      effect: "allow",
    },
  });
});

const ADMIN = "staff-e2e";
const words = (body: string) => ({
  title: { fr: "Conditions générales de vente" },
  articles: [{ heading: { fr: "Objet", en: "Purpose" }, body: { fr: body } }],
});
const write = (path: string, version: number, body: string, sub = ADMIN) =>
  ctx
    .asSub(sub)
    .put(`${LEGAL}/${path}`)
    .send({ version, ...words(body) });
const publish = (path: string, version: number, sub = ADMIN) =>
  ctx.asSub(sub).post(`${LEGAL}/${path}/publish`).send({ version });
const listed = async (sub = ADMIN) =>
  jsonBody<FolieEventLegalTextsView>(await ctx.asSub(sub).get(LEGAL).expect(200));
const salesTerms = async (company: string): Promise<FolieEventLegalTextView | undefined> =>
  (await listed()).texts.find((text) => text.company?.id === company);
const version = async (id: string) =>
  jsonBody<FolieEventLegalVersionView>(
    await ctx.http().get(`${PUBLIC}/published/${id}`).expect(200),
  );

describe("Folie Events — les textes légaux", () => {
  it("un brouillon reste à l'équipe ; publié, il se relit même remplacé", async () => {
    await write(`sales-terms/${arcs}`, 0, "Première version").expect(204);
    expect(await salesTerms(arcs)).toMatchObject({
      kind: "sales_terms",
      version: 1,
      published: null,
      unpublishedChanges: true,
    });
    await publish(`sales-terms/${arcs}`, 1).expect(204);
    const first = (await salesTerms(arcs))?.published;
    expect(first).toMatchObject({ number: 1 });

    await write(`sales-terms/${arcs}`, 2, "Seconde version").expect(204);
    expect((await version(first?.versionId ?? "")).superseded).toBe(false);
    await publish(`sales-terms/${arcs}`, 3).expect(204);
    expect(await version(first?.versionId ?? "")).toMatchObject({
      number: 1,
      superseded: true,
      sellerName: "La Folie Douce Les Arcs",
      articles: [{ heading: { fr: "Objet", en: "Purpose" }, body: { fr: "Première version" } }],
    });
    expect((await salesTerms(arcs))?.published?.number).toBe(2);
    expect((await salesTerms(isere))?.published).toBeNull();
  });

  it("une version publiée ne se réécrit ni ne se supprime, même en base", async () => {
    await write(`sales-terms/${arcs}`, 0, "Gravé").expect(204);
    await publish(`sales-terms/${arcs}`, 1).expect(204);
    const kept = /ne se réécrit pas/u;
    await expect(ctx.prisma.legalTextVersion.updateMany({ data: { number: 9 } })).rejects.toThrow(
      kept,
    );
    await expect(ctx.prisma.legalTextVersion.deleteMany()).rejects.toThrow(kept);
  });

  it("deux publications en même temps : une seule passe, l'autre dit de recharger", async () => {
    await write(`sales-terms/${arcs}`, 0, "Une fois").expect(204);
    const answers = await Promise.all([
      publish(`sales-terms/${arcs}`, 1),
      publish(`sales-terms/${arcs}`, 1),
    ]);
    expect(answers.map(({ status }) => status).sort((a, b) => a - b)).toEqual([204, 409]);
    expect(await ctx.prisma.legalTextVersion.count()).toBe(1);
  });

  it("Marie n'écrit que les CGV de sa société, et pas un texte du site", async () => {
    await write(`sales-terms/${arcs}`, 0, "Les Arcs", MARIE_SUB).expect(204);
    await write(`sales-terms/${isere}`, 0, "Val d'Isère", MARIE_SUB).expect(404);
    await write("site/privacy", 0, "Confidentialité", MARIE_SUB).expect(409);
    const seen = await listed(MARIE_SUB);
    expect(seen.canWriteSiteTexts).toBe(false);
    expect(seen.texts.map(({ kind, company }) => company?.id ?? kind)).toEqual([
      arcs,
      "terms_of_use",
      "privacy",
      "legal_notice",
    ]);
  });

  it("un texte du site se lit en ligne une fois publié, et s'inscrit au journal de chaque société", async () => {
    await ctx.http().get(`${PUBLIC}/site/privacy`).expect(404);
    await write("site/privacy", 0, "Vos données").expect(204);
    await ctx.http().get(`${PUBLIC}/site/privacy`).expect(404);
    await publish("site/privacy", 1).expect(204);
    const read = jsonBody<FolieEventLegalVersionView>(
      await ctx.http().get(`${PUBLIC}/site/privacy`).expect(200),
    );
    expect(read).toMatchObject({ number: 1, sellerName: null, superseded: false });
    await ctx.http().get(`${PUBLIC}/site/sales_terms`).expect(400);
    await ctx.http().get(`${PUBLIC}/versions/inconnue`).expect(404);
    const facts = await ctx.prisma.activityEvent.findMany({
      where: { type: "folie_event_legal_text.published" },
    });
    expect(facts).toHaveLength(2);
  });
});
