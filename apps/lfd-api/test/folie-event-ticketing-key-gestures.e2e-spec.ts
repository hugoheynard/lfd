/**
 * E2E des **gestes de l'équipe sur les clés de la billetterie**
 * (`plan-cles-des-billets.md`, § 5) : le droit à part, changer et retirer par
 * les vraies routes, « enregistré, pas encore appliqué » quand la relecture
 * échoue, et ce que le téléphone de la porte en apprend.
 */
import type {
  FolieEventTicketingKeyPurpose,
  FolieEventTicketingKeysView,
} from "@lfd/backoffice-contracts";
import type {
  FolieEventDoorChangesView,
  FolieEventDoorSessionView,
} from "@lfd/folie-event-contracts";

import { TicketingKeysUpkeep } from "../src/folie-event/ticketing/keys/domain/ports/ticketing-keys-upkeep.js";
import { TicketSigner } from "../src/folie-event/ticketing/keys/domain/ticket-signer.js";
import { TicketingKeySource } from "../src/folie-event/ticketing/keys/infrastructure/ticketing-key-source.js";
import { StaffAccessCache } from "../src/staff/permissions/staff-access-cache.port.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, jsonBody, type E2eContext } from "./e2e-harness.js";
import {
  accessOf,
  body,
  myTickets,
  nextIp,
  register,
  ticketIdsOf,
} from "./folie-event-registration-scene.js";
import { EVENT_ROOT, eventScene, MARIE_SUB, poster } from "./folie-event-scene.js";
import { READY, move, readyEvent, type ReadyEvent } from "./folie-event-seats-scene.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";

const KEYS = `${EVENT_ROOT}/ticketing-keys`;
const DOOR = "/folie-event/door";
const DOOR_HEADER = "x-folie-event-door-token";
const ADMIN = "staff-e2e";

let ctx: E2eContext;
let arcs: string;
let image: string;

beforeAll(async () => {
  ctx = await bootstrapE2e({ overrides: [ADMIN_VERIFIER_OVERRIDE] });
});
afterAll(async () => {
  // La suite suivante recrée les siennes à son démarrage.
  await ctx.prisma.folieEventTicketingKey.deleteMany();
  await ctx.close();
});
beforeEach(async () => {
  await ctx.reset();
  await ctx.prisma.folieEventTicketingKey.deleteMany();
  await ctx.app.get(TicketingKeysUpkeep, { strict: false }).refresh();
  ({ arcs } = await eventScene(ctx));
  image = await poster(ctx, 949);
});

const rows = () => ctx.prisma.folieEventTicketingKey.findMany({ orderBy: { id: "asc" } });
const rotate = (purpose: string, intent = freshIntent(), sub = ADMIN) =>
  ctx.asSub(sub).post(`${KEYS}/${purpose}/rotate`).set(INTENT_KEY, intent);
const withdraw = (id: string, intent = freshIntent(), sub = ADMIN) =>
  ctx.asSub(sub).post(`${KEYS}/${id}/withdraw`).set(INTENT_KEY, intent);

async function ringOf(purpose: FolieEventTicketingKeyPurpose) {
  const view = jsonBody<FolieEventTicketingKeysView>(await ctx.asSub(ADMIN).get(KEYS).expect(200));
  const ring = view.rings.find((one) => one.purpose === purpose);
  if (ring === undefined) throw new RangeError(`aucun anneau ${purpose}`);
  return ring;
}

/** La clé qui signe, telle que l'écran la dit. */
async function signing(purpose: FolieEventTicketingKeyPurpose): Promise<string> {
  return (await ringOf(purpose)).keys.find(({ state }) => state === "signing")?.id ?? "aucune";
}

const facts = async () => {
  const found = await ctx.prisma.activityEvent.findMany({
    where: { type: { startsWith: "folie_event_ticketing_key." } },
    orderBy: { id: "asc" },
  });
  return found.map(({ type, subjectId, payload }) => ({ type, subjectId, payload }));
};

/** La base ne répond plus à la lecture des clés, le temps d'un geste. */
async function whileUnreadable(work: () => Promise<void>): Promise<void> {
  const source = ctx.app.get(TicketingKeySource, { strict: false });
  const readAll = source.readAll.bind(source);
  source.readAll = () => Promise.reject(new Error("la base ne répond pas (e2e)"));
  try {
    await work();
  } finally {
    source.readAll = readAll;
  }
}

async function allowMarie(action: "read" | "write"): Promise<void> {
  const marie = await ctx.prisma.staffUser.findFirstOrThrow({ where: { auth0Id: MARIE_SUB } });
  await ctx.prisma.staffPermissionOverride.create({
    data: { staffUserId: marie.id, resource: "folie_event_keys", action, effect: "allow" },
  });
  // Écrit en base, sans le geste qui vide le cache des accès : son signal arrive après
  // coup, et la requête suivante pouvait le devancer (403 au lieu de 200, en CI).
  ctx.app.get(StaffAccessCache).forgetAll();
}

/** Une inscription à une soirée en ligne : son billet, son lien. */
async function registered(): Promise<{ event: ReadyEvent; ticketId: string; link: string }> {
  const event = await readyEvent(ctx, arcs, image, { capacity: 40 });
  await move(ctx, event.id, "publish", READY).expect(204);
  const sent = body(event);
  await register(ctx, event.slug, sent).expect(202);
  const [ticketId = ""] = await ticketIdsOf(ctx, sent.requestId);
  return { event, ticketId, link: await accessOf(ctx, sent.requestId) };
}

async function doorToken(sessionId: string): Promise<string> {
  const issued = jsonBody<{ openingCode: string }>(
    await ctx
      .asSub(ADMIN)
      .post(`${EVENT_ROOT}/sessions/${sessionId}/door-accesses`)
      .set(INTENT_KEY, freshIntent())
      .send({ label: "Porte A" })
      .expect(201),
  );
  const answer = await ctx
    .http()
    .post(`${DOOR}/open`)
    .set("x-lfc-client-ip", nextIp())
    .send({ code: issued.openingCode })
    .expect(200);
  return jsonBody<{ token: string }>(answer).token;
}

const door = (token: string, path: string) =>
  ctx.http().get(`${DOOR}/${path}`).set("x-lfc-client-ip", nextIp()).set(DOOR_HEADER, token);

describe("Folie Events — le droit des clés", () => {
  it("sans lui, rien ; en lecture, voir sans toucher ; sans mur par société", async () => {
    const id = await signing("access_link");
    await ctx.asSub(MARIE_SUB).get(KEYS).expect(403);
    await rotate("access_link", freshIntent(), MARIE_SUB).expect(403);
    await withdraw(id, freshIntent(), MARIE_SUB).expect(403);

    await allowMarie("read");
    await ctx.asSub(MARIE_SUB).get(KEYS).expect(200);
    await rotate("access_link", freshIntent(), MARIE_SUB).expect(403);
    await withdraw(id, freshIntent(), MARIE_SUB).expect(403);
    expect(await rows()).toHaveLength(2);

    // Marie ne gère qu'une société sur deux : la clé, elle, les sert toutes.
    await allowMarie("write");
    await withdraw(id, freshIntent(), MARIE_SUB).expect(204);
    expect((await ringOf("access_link")).keys.at(-1)?.withdrawn?.name).toBe("Marie Blanc");
  });

  it("un usage ou une clé inconnus, ou une demande sans identifiant, se refusent sans rien écrire", async () => {
    await rotate("autre").expect(400);
    await withdraw("k9").expect(404);
    await ctx.asSub(ADMIN).post(`${KEYS}/access_link/rotate`).expect(400);
    expect(await rows()).toHaveLength(2);
    expect(await facts()).toEqual([]);
  });
});

describe("Folie Events — changer une clé", () => {
  it("le QR attend 48 heures, et une seule clé attend ; rien de secret ne sort", async () => {
    const before = await signing("ticket_qr");
    await rotate("ticket_qr").expect(204);
    const { keys } = await ringOf("ticket_qr");
    expect(keys.map(({ state }) => state)).toEqual(["waiting", "signing"]);
    expect(keys[1]).toMatchObject({ id: before, createdBy: { by: "server" } });
    const [waiting] = keys;
    const wait = Date.parse(waiting?.signsFrom ?? "") - Date.parse(waiting?.createdAt ?? "");
    expect(wait).toBe(48 * 3_600_000);
    expect(waiting?.createdBy).toMatchObject({ by: "staff" });

    const refused = await rotate("ticket_qr").expect(409);
    expect(refused.body).toMatchObject({ code: "folie_event.ticketing_key.already_waiting" });
    expect(await facts()).toEqual([
      {
        type: "folie_event_ticketing_key.rotated",
        subjectId: waiting?.id,
        payload: {
          subjectLabel: waiting?.id.slice(0, 8),
          purpose: "ticket_qr",
          signsFrom: waiting?.signsFrom,
        },
      },
    ]);

    const listed = await ctx.asSub(ADMIN).get(KEYS).expect(200);
    const journal = JSON.stringify(await facts());
    for (const { secretSealed, publicSpki } of await rows()) {
      for (const hidden of [secretSealed, publicSpki]) {
        if (hidden !== null)
          expect(`${listed.text}${refused.text}${journal}`).not.toContain(hidden);
      }
    }
    expect(listed.text).not.toMatch(/secret|sealed|spki|private/iu);
  });

  it("la clé des liens sert aussitôt, et le lien déjà envoyé marche toujours", async () => {
    const { link } = await registered();
    const before = await signing("access_link");
    await rotate("access_link").expect(204);
    expect(await signing("access_link")).not.toBe(before);
    await myTickets(ctx, link).expect(200);
  });
});

/** Une clé n'est à aucune société : le mur entre sociétés ne doit pas cacher ces gestes. */
describe("Folie Events — les gestes sur les clés, au journal", () => {
  it("changer et retirer s'y lisent, sans secret", async () => {
    const id = await signing("access_link");
    await rotate("access_link").expect(204);
    await withdraw(id).expect(204);
    const read = async (type: string) =>
      jsonBody<{ events: { subjectId: string }[] }>(
        await ctx.asSub(ADMIN).get(`/admin/activity?type=${type}`).expect(200),
      ).events.map(({ subjectId }) => subjectId);
    expect(await read("folie_event_ticketing_key.rotated")).toHaveLength(1);
    expect(await read("folie_event_ticketing_key.withdrawn")).toEqual([id]);
  });
});

describe("Folie Events — retirer une clé", () => {
  it("le lien déjà envoyé ne s'ouvre plus dès la réponse ; la retirer encore réussit, un seul fait", async () => {
    const { link } = await registered();
    const id = await signing("access_link");
    await withdraw(id).expect(204);
    const refused = await myTickets(ctx, link);
    expect(refused.status).toBeGreaterThanOrEqual(400);
    expect(refused.status).toBeLessThan(500);
    expect(await signing("access_link")).not.toBe(id);

    await withdraw(id).expect(204);
    expect(await rows()).toHaveLength(3);
    expect(await facts()).toEqual([
      {
        type: "folie_event_ticketing_key.withdrawn",
        subjectId: id,
        payload: { subjectLabel: id.slice(0, 8), purpose: "access_link", replaced: true },
      },
    ]);
  });

  it.each(["la même demande", "une demande neuve"])(
    "relecture en panne : 503 « enregistré, pas encore appliqué » ; %s relit et applique",
    async (again) => {
      const { link } = await registered();
      const id = await signing("access_link");
      const intent = freshIntent();
      await whileUnreadable(async () => {
        const answer = await withdraw(id, intent).expect(503);
        expect(answer.body).toMatchObject({ code: "folie_event.ticketing_key.not_applied" });
        expect(jsonBody<{ message: string }>(answer).message).toMatch(
          /enregistré, mais pas encore appliqué.*Recommencez/u,
        );
        expect(answer.text).not.toContain("ne répond pas");
        // Le rejeu d'une intention scellée relit aussi : il échoue tant que la panne dure.
        await withdraw(id, intent).expect(503);
      });
      // Retirée en base, encore admise par ce serveur : c'est ce que le 503 dit.
      expect((await rows()).find((row) => row.id === id)?.withdrawnAt).not.toBeNull();
      await myTickets(ctx, link).expect(200);

      await withdraw(id, again === "la même demande" ? intent : freshIntent()).expect(204);
      expect((await myTickets(ctx, link)).status).toBeGreaterThanOrEqual(400);
      expect(await rows()).toHaveLength(3);
      expect(await facts()).toHaveLength(1);
    },
  );
});

describe("Folie Events — la porte, quand une clé est retirée", () => {
  it("les changements suivants portent la clé neuve et la retirée ; le billet déposé est entré, le QR réémis dit « déjà entré »", async () => {
    const { event, ticketId } = await registered();
    const token = await doorToken(event.sessionId);
    const signer = ctx.app.get(TicketSigner, { strict: false });
    const oldQr = signer.sign(ticketId);
    const loaded = jsonBody<FolieEventDoorSessionView>(await door(token, "session").expect(200));
    const id = await signing("ticket_qr");
    expect(loaded.verificationKeys.map(({ kid }) => kid)).toEqual([id]);
    expect(loaded.withdrawnKids).toEqual([]);

    await withdraw(id).expect(204);
    const fresh = await signing("ticket_qr");
    const heard = jsonBody<FolieEventDoorChangesView>(
      await door(token, `changes?since=${loaded.cursor}`).expect(200),
    );
    expect(heard.tickets).toEqual([]);
    expect(heard.keys?.verificationKeys.map(({ kid }) => kid)).toEqual([fresh]);
    expect(heard.keys?.withdrawnKids).toEqual([id]);
    const reloaded = jsonBody<FolieEventDoorSessionView>(await door(token, "session").expect(200));
    expect(reloaded).toMatchObject(heard.keys ?? { keys: "attendues" });

    const deposit = async (clientId: string, qr: string) => {
      const answer = await ctx
        .http()
        .post(`${DOOR}/passages`)
        .set("x-lfc-client-ip", nextIp())
        .set(DOOR_HEADER, token)
        .send({
          since: heard.cursor,
          passages: [{ clientId, deviceAt: new Date().toISOString(), kind: "ticket_entry", qr }],
        })
        .expect(200);
      return jsonBody<{
        results: { outcome: string }[];
        changes: FolieEventDoorChangesView;
      }>(answer);
    };
    const entered = await deposit("p-1", oldQr);
    expect(entered.results[0]?.outcome).toBe("admitted");
    expect(entered.changes.keys?.withdrawnKids).toEqual([id]);
    const ticket = await ctx.prisma.folieEventTicket.findUniqueOrThrow({ where: { id: ticketId } });
    expect(ticket.state).toBe("used");
    const reissued = signer.sign(ticketId);
    expect(reissued.startsWith(`${fresh}.`)).toBe(true);
    expect((await deposit("p-2", reissued)).results[0]?.outcome).toBe("duplicate");
  });
});
