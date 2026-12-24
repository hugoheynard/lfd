/**
 * E2E des **lieux, thèmes et affiches** de Folie Event (`plan-e1.md`, lot E1.2).
 *
 * Le vrai Postgres prouve le mur sur chaque route, l'unicité des noms,
 * l'arrivée simultanée de deux corrections, et qu'une affiche montrée par une
 * autre société ne se supprime ni ne se remplace à la médiathèque.
 */
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, jsonBody, type E2eContext } from "./e2e-harness.js";
import {
  ENTITIES,
  EVENT_ROOT as ROOT,
  eventScene,
  MARIE_SUB,
  poster,
} from "./folie-event-scene.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";

const UNKNOWN = "01K00000000000000000000009";

let ctx: E2eContext;
let arcs: string;
let isere: string;

beforeAll(async () => {
  ctx = await bootstrapE2e({ overrides: [ADMIN_VERIFIER_OVERRIDE] });
});

afterAll(async () => {
  await ctx.close();
});

/** L'admin gère les deux sociétés ; Marie, Les Arcs seulement. */
beforeEach(async () => {
  await ctx.reset();
  ({ arcs, isere } = await eventScene(ctx));
});

const admin = () => ctx.asSub("staff-e2e");
const marie = () => ctx.asSub(MARIE_SUB);

const VENUE = {
  name: "La Terrasse",
  address: {
    line1: "Front de neige",
    line2: "",
    postalCode: "73700",
    city: "Bourg",
    countryCode: "FR",
  },
  maxAttendance: 800,
};
const theme = (name: string, posterUrl: string | null = null) => ({
  name,
  posterUrl,
  text: { fr: "Disco" },
});

type Kind = "venues" | "themes";
function create(kind: Kind, legalEntityId: string, details: object, as = admin) {
  return as()
    .post(`${ROOT}/${kind}`)
    .set(INTENT_KEY, freshIntent())
    .send({ legalEntityId, ...details });
}
async function created(kind: Kind, legalEntityId: string, details: object): Promise<string> {
  return jsonBody<{ id: string }>(await create(kind, legalEntityId, details).expect(201)).id;
}

describe("Folie Events — les lieux et les thèmes", () => {
  it("crée, corrige, archive et restaure un lieu ; chaque geste au journal, sans doublon au rejeu", async () => {
    const id = await created("venues", arcs, VENUE);
    const path = `${ROOT}/venues/${id}`;
    const corrected = { ...VENUE, maxAttendance: 900, version: 1 };
    await admin().put(path).send(corrected).expect(204);
    await admin().put(path).send(corrected).expect(204);
    await admin()
      .put(path)
      .send({ ...VENUE, maxAttendance: 700, version: 1 })
      .expect(409);
    await admin().post(`${path}/archive`).send({ version: 2 }).expect(204);
    expect(jsonBody(await admin().get(`${ROOT}/venues`).expect(200))).toEqual([]);
    expect(jsonBody(await admin().get(`${ROOT}/venues?status=archived`).expect(200))).toHaveLength(
      1,
    );
    await admin().post(`${path}/restore`).send({ version: 3 }).expect(204);

    expect(jsonBody(await admin().get(path).expect(200))).toEqual({
      id,
      legalEntityId: arcs,
      ...VENUE,
      maxAttendance: 900,
      status: "active",
      version: 4,
      enteredMaxAttendance: 900,
      spaceCount: 0,
      spacesWithoutLimit: 0,
    });
    const facts = await ctx.prisma.activityEvent.findMany({
      where: { subjectId: id },
      orderBy: { id: "asc" },
    });
    expect(facts.map((fact) => fact.type)).toEqual(
      ["declared", "details_changed", "archived", "restored"].map(
        (verb) => `folie_event_venue.${verb}`,
      ),
    );
    expect(facts[1]?.payload).toMatchObject({
      legalEntityId: arcs,
      legalEntity: "La Folie Douce Les Arcs",
      changes: { maxAttendance: { from: 800, to: 900 } },
    });
  });

  it.each(["venues", "themes"] as const)("%s : le mur tient sur chaque route", async (kind) => {
    const details = kind === "venues" ? VENUE : theme("Secret");
    const id = await created(kind, isere, details);
    const path = `${ROOT}/${kind}/${id}`;

    expect(jsonBody(await marie().get(`${ROOT}/${kind}`).expect(200))).toEqual([]);
    expect(
      jsonBody(await marie().get(`${ROOT}/${kind}?legalEntityId=${isere}`).expect(200)),
    ).toEqual([]);
    await marie().get(path).expect(404);
    await marie()
      .put(path)
      .send({ ...details, name: "Pris", version: 1 })
      .expect(404);
    await marie().post(`${path}/archive`).send({ version: 1 }).expect(404);
    await marie().post(`${path}/restore`).send({ version: 1 }).expect(404);
    await create(kind, isere, details, marie).expect(404);
    if (kind === "themes") {
      await marie()
        .post(`${path}/duplicate`)
        .set(INTENT_KEY, freshIntent())
        .send({ legalEntityId: arcs })
        .expect(404);
    }
    expect(jsonBody(await admin().get(path).expect(200))).toMatchObject({
      status: "active",
      version: 1,
    });
  });

  it("un nom de thème est unique par société, parmi ceux en service", async () => {
    const first = await created("themes", arcs, theme("Années 80"));
    await create("themes", arcs, theme("ANNÉES 80")).expect(409);
    await created("themes", isere, theme("Années 80"));
    await admin().post(`${ROOT}/themes/${first}/archive`).send({ version: 1 }).expect(204);
    await created("themes", arcs, theme("Années 80"));
    await admin().post(`${ROOT}/themes/${first}/restore`).send({ version: 2 }).expect(409);
  });

  it("copie un thème vers une autre société ; une société archivée n'en reçoit plus", async () => {
    const source = await created("themes", arcs, theme("Années 80"));
    const copy = () =>
      admin()
        .post(`${ROOT}/themes/${source}/duplicate`)
        .set(INTENT_KEY, freshIntent())
        .send({ legalEntityId: isere });
    const { id } = jsonBody<{ id: string }>(await copy().expect(201));
    expect(jsonBody(await admin().get(`${ROOT}/themes/${id}`).expect(200))).toMatchObject({
      legalEntityId: isere,
      text: { fr: "Disco" },
    });
    await admin().put(`${ENTITIES}/${isere}/archived`).send({ archived: true }).expect(204);
    await copy().expect(409);
    await admin().get(`${ROOT}/themes/${id}`).expect(200);
  });

  it("deux corrections simultanées de la même version : une seule passe", async () => {
    const id = await created("themes", arcs, theme("Années 80"));
    const statuses = await Promise.all(
      ["Années 90", "Années 2000"].map(
        async (name) =>
          (
            await admin()
              .put(`${ROOT}/themes/${id}`)
              .send({ ...theme(name), version: 1 })
          ).status,
      ),
    );
    expect(statuses.sort()).toEqual([204, 409]);
  });

  it("refuse un identifiant inconnu et une saisie illisible", async () => {
    await admin().get(`${ROOT}/venues/${UNKNOWN}`).expect(404);
    await create("venues", arcs, { ...VENUE, maxAttendance: 0 }).expect(400);
    await create("themes", arcs, theme("Sans image", "https://media.test/inconnue.webp")).expect(
      404,
    );
  });
});

describe("Folie Events — les affiches à la médiathèque", () => {
  it("l'affiche d'une autre société compte sans se nommer, ne se supprime ni ne se remplace", async () => {
    const [shared, next] = [await poster(ctx, 901), await poster(ctx, 902)];
    const mine = await created("themes", arcs, theme("Années 80", shared));
    const theirs = await created("themes", isere, theme("Soirée secrète", shared));

    const seen = await marie().get("/media/carriers").query({ url: shared }).expect(200);
    const carriers = jsonBody<readonly { kind: string; id: string }[]>(seen);
    expect(carriers.map(({ kind }) => kind)).toEqual(["folie_event_theme", "restricted"]);
    expect(carriers[0]?.id).toBe(mine);
    expect(JSON.stringify(carriers)).not.toContain("secrète");
    expect(JSON.stringify(carriers)).not.toContain(theirs);

    await marie()
      .delete(`/media?url=${encodeURIComponent(shared)}`)
      .expect(409);
    const replace = (as: typeof admin) =>
      as().post("/media/replace").set(INTENT_KEY, freshIntent()).send({ from: shared, to: next });
    await replace(marie).expect(409);
    expect(jsonBody(await admin().get(`${ROOT}/themes/${mine}`).expect(200))).toMatchObject({
      posterUrl: shared,
    });

    await replace(admin).expect(204);
    expect(jsonBody(await admin().get(`${ROOT}/themes/${theirs}`).expect(200))).toMatchObject({
      posterUrl: next,
      version: 2,
    });
  });
});
