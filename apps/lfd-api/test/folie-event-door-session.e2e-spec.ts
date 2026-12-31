/**
 * E2E de **la séance chargée à la porte** de Folie Event (`plan-e3.md`, lot
 * E3.2, § 6.4 et § 7.2) : le téléphone charge les billets de sa séance sans
 * aucun e-mail, demande ce qui a changé depuis son curseur, cherche un nom ou
 * un code. Le curseur ne saute jamais un changement, même fait pendant une
 * transaction longue ; une annulation de soirée et une écriture concurrente
 * ne se bloquent pas ; le mur est celui de l'accès.
 */
import type { FolieEventDoorOpenedView } from "../src/folie-event/ticketing/door/application/door-access.views.js";
import type {
  FolieEventDoorChangesView,
  FolieEventDoorSessionView,
  FolieEventDoorTicketView,
} from "../src/folie-event/ticketing/door/application/door-session.views.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, jsonBody, type E2eContext } from "./e2e-harness.js";
import { cancelTicket, offerBody, offered, recipient } from "./folie-event-guests-scene.js";
import {
  accessOf,
  body,
  giveBack,
  nextEmail,
  nextIp,
  register,
  ticketIdsOf,
} from "./folie-event-registration-scene.js";
import { EVENT_ROOT, eventScene, poster } from "./folie-event-scene.js";
import {
  READY,
  move,
  readyEvent,
  type ReadyEvent,
  type ReadyOptions,
} from "./folie-event-seats-scene.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";

const ADMIN_SUB = "staff-e2e";
const DOOR = "/folie-event/door";
const DOOR_HEADER = "x-folie-event-door-token";
/** Le temps laissé à une écriture bloquée pour prouver qu'elle attend. */
const BLOCKED_MS = 400;

let ctx: E2eContext;
let arcs: string;
let isere: string;
let image: string;

beforeAll(async () => {
  ctx = await bootstrapE2e({ overrides: [ADMIN_VERIFIER_OVERRIDE] });
});
afterAll(async () => {
  await ctx.close();
});
beforeEach(async () => {
  await ctx.reset();
  ({ arcs, isere } = await eventScene(ctx));
  image = await poster(ctx, 942);
});

async function published(legalEntityId = arcs, options: ReadyOptions = {}): Promise<ReadyEvent> {
  const event = await readyEvent(ctx, legalEntityId, image, options);
  await move(ctx, event.id, "publish", READY).expect(204);
  return event;
}

/** Un accès ouvert par l'admin, le jeton du téléphone en retour. */
async function doorToken(sessionId: string): Promise<{ id: string; token: string }> {
  const issued = jsonBody<{ id: string; openingCode: string }>(
    await ctx
      .asSub(ADMIN_SUB)
      .post(`${EVENT_ROOT}/sessions/${sessionId}/door-accesses`)
      .set(INTENT_KEY, freshIntent())
      .send({ label: "Porte A" })
      .expect(201),
  );
  const opened = jsonBody<FolieEventDoorOpenedView>(
    await ctx
      .http()
      .post(`${DOOR}/open`)
      .set("x-lfc-client-ip", nextIp())
      .send({ code: issued.openingCode })
      .expect(200),
  );
  return { id: issued.id, token: opened.token };
}

const door = (token: string, path: string) =>
  ctx.http().get(`${DOOR}/${path}`).set("x-lfc-client-ip", nextIp()).set(DOOR_HEADER, token);

async function loaded(token: string): Promise<FolieEventDoorSessionView> {
  return jsonBody<FolieEventDoorSessionView>(await door(token, "session").expect(200));
}

async function changes(token: string, since: string): Promise<FolieEventDoorChangesView> {
  return jsonBody<FolieEventDoorChangesView>(
    await door(token, `changes?since=${since}`).expect(200),
  );
}

/** Inscrit une personne ; rend son e-mail, la demande et son premier billet. */
async function registered(event: ReadyEvent, name = "Ana Lopez", count = 1) {
  const sent = body(event, {
    name,
    email: nextEmail("porte"),
    lines: [{ ticketTypeId: event.ticketTypeId, count }],
  });
  await register(ctx, event.slug, sent).expect(202);
  const ids = await ticketIdsOf(ctx, sent.requestId);
  return { email: sent.email, requestId: sent.requestId, ids };
}

/** Une porte qu'on ouvre à la main, pour tenir une transaction ouverte. */
function opened(): { promise: Promise<void>; open: () => void } {
  let open = (): void => undefined;
  const promise = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { promise, open };
}

/** Annule un billet en SQL, dans la transaction donnée : le déclencheur numérote. */
function cancelInSql(
  tx: Pick<E2eContext["prisma"], "$executeRaw">,
  ticketId: string,
): Promise<number> {
  return tx.$executeRaw`
    UPDATE "folie_event"."ticket"
       SET "state" = 'cancelled', "cancelled_at" = now(), "cancellation_reason" = 'cancelled_by_team'
     WHERE "id" = ${ticketId}`;
}

describe("Folie Events — la séance chargée sur le téléphone", () => {
  it("la séance, ses tarifs, ses billets et les clés publiques ; aucun e-mail nulle part", async () => {
    const event = await published();
    const ana = await registered(event, "Ana Lopez", 2);
    const guest = nextEmail("presse");
    await offered(ctx, event.id, offerBody(event, [recipient(guest, { name: "Léa Presse" })]));
    const { id: accessId, token } = await doorToken(event.sessionId);

    const answer = await door(token, "session").expect(200);
    const view = jsonBody<FolieEventDoorSessionView>(answer);
    expect(answer.headers["cache-control"]).toBe("no-store");
    expect(view.session).toMatchObject({ id: event.sessionId, title: { fr: "Années 80" } });
    expect(view.ticketTypes).toEqual([{ id: event.ticketTypeId, name: { fr: "Entrée libre" } }]);
    expect(view.tickets).toHaveLength(3);
    expect(view.tickets.map(({ holderName }) => holderName).sort()).toEqual([
      "Ana Lopez",
      "Ana Lopez",
      "Léa Presse",
    ]);
    expect(view.verificationKeys.length).toBeGreaterThan(0);
    expect(view.doors).toEqual([{ id: accessId, label: "Porte A" }]);
    expect(view.cursor).toBe("3");

    const everything = [
      answer.text,
      (await door(token, `changes?since=0`).expect(200)).text,
      (await door(token, "search?q=lopez").expect(200)).text,
      (await door(token, "search?q=presse").expect(200)).text,
    ].join("\n");
    expect(everything).not.toContain("@");
    expect(everything).not.toContain(ana.email);
    expect(everything).not.toContain(guest);
    expect(everything).not.toContain("privateKey");
  });

  it("la recherche par nom ou par code, bornée à la séance de l'accès", async () => {
    const event = await published();
    const ana = await registered(event, "Ana Lopez");
    await registered(event, "Bruno Petit");
    const [ticketId = ""] = ana.ids;
    const { code } = await ctx.prisma.folieEventTicket.findUniqueOrThrow({
      where: { id: ticketId },
    });
    const { token } = await doorToken(event.sessionId);

    const byName = jsonBody<FolieEventDoorTicketView[]>(
      await door(token, "search?q=LOP").expect(200),
    );
    expect(byName.map(({ id }) => id)).toEqual([ticketId]);
    // Une faute de frappe, à la porte, ne renvoie personne chez lui.
    const misspelt = jsonBody<FolieEventDoorTicketView[]>(
      await door(token, "search?q=lopze").expect(200),
    );
    expect(misspelt.map(({ id }) => id)).toEqual([ticketId]);
    const byCode = jsonBody<FolieEventDoorTicketView[]>(
      await door(token, `search?q=${code.toLowerCase()}`).expect(200),
    );
    expect(byCode.map(({ id }) => id)).toEqual([ticketId]);
    await door(token, "search?q=a").expect(400);
    await door(token, "search?q=ana&session=autre").expect(400);
  });
});

describe("Folie Events — la liste rechargée après une entrée", () => {
  it("dit quelle porte a fait entrer le billet, et un compteur du même instant que le curseur", async () => {
    const event = await published();
    const [ticketId = ""] = (await registered(event, "Ana Lopez")).ids;
    const { id: accessId, token } = await doorToken(event.sessionId);
    const deviceAt = new Date(Date.now() - 3_600_000).toISOString();
    await ctx
      .http()
      .post(`${DOOR}/passages`)
      .set("x-lfc-client-ip", nextIp())
      .set(DOOR_HEADER, token)
      .send({
        since: "0",
        passages: [
          { clientId: "p1", deviceAt, kind: "ticket_entry", ticketId },
          { clientId: "p2", deviceAt, kind: "walk_in" },
        ],
      })
      .expect(200);

    const view = await loaded(token);
    expect(view.tickets).toMatchObject([
      {
        id: ticketId,
        state: "used",
        firstEntryAccessId: accessId,
        // L'heure du téléphone, pas celle de la réception.
        firstEntryDeviceAt: deviceAt,
      },
    ]);
    expect(view.presence).toMatchObject({ ticketEntries: 1, walkIns: 1, exits: 0, present: 2 });
    // Le compteur couvre déjà ces passages : rien ne revient depuis ce curseur.
    expect((await changes(token, view.cursor)).passages).toEqual([]);
  });
});

describe("Folie Events — ce qui a changé depuis le curseur", () => {
  it("une inscription, un rendu, une offre et une annulation par l'équipe apparaissent, dans l'ordre", async () => {
    const event = await published();
    const first = await registered(event, "Ana Lopez");
    const { token } = await doorToken(event.sessionId);
    const { cursor, verificationKeys, withdrawnKids } = await loaded(token);
    expect(await changes(token, cursor)).toEqual({
      keys: { verificationKeys, withdrawnKids },
      ticketTypes: [],
      tickets: [],
      passages: [],
      cursor,
      complete: true,
    });

    const [returned = ""] = first.ids;
    await giveBack(ctx, await accessOf(ctx, first.requestId), returned).expect(204);
    const [gift = ""] = await offered(ctx, event.id, offerBody(event, [recipient(nextEmail())]));
    const second = await registered(event, "Bruno Petit");
    const [cancelled = ""] = second.ids;
    await cancelTicket(ctx, cancelled).expect(204);

    const seen = await changes(token, cursor);
    expect(seen.complete).toBe(true);
    expect(seen.tickets.map(({ id, state }) => [id, state])).toEqual([
      [returned, "cancelled"],
      [gift, "valid"],
      [cancelled, "cancelled"],
    ]);
    expect(BigInt(seen.cursor)).toBe(BigInt(cursor) + 4n);
    expect(await changes(token, seen.cursor)).toMatchObject({ tickets: [], cursor: seen.cursor });
  });

  it("refuse un curseur absent, négatif ou mal formé", async () => {
    const event = await published();
    const { token } = await doorToken(event.sessionId);
    await door(token, "changes").expect(400);
    await door(token, "changes?since=-1").expect(400);
    await door(token, "changes?since=abc").expect(400);
  });

  it("une transaction longue ne retient personne, et son changement n'est jamais sauté", async () => {
    const event = await published();
    const ana = await registered(event, "Ana Lopez");
    const bruno = await registered(event, "Bruno Petit");
    const [slow = ""] = ana.ids;
    const [fast = ""] = bruno.ids;
    const { token } = await doorToken(event.sessionId);
    const { cursor } = await loaded(token);

    const gate = opened();
    const written = opened();
    // Le numéro se prend au commit : la transaction longue n'en tient aucun.
    const longOne = ctx.prisma.$transaction(
      async (tx) => {
        await cancelInSql(tx, slow);
        written.open();
        await gate.promise;
      },
      { timeout: 10_000 },
    );
    await written.promise;
    await ctx.prisma.$transaction(async (tx) => cancelInSql(tx, fast));
    const first = await changes(token, cursor);
    expect(first.tickets.map(({ id }) => id)).toEqual([fast]);

    gate.open();
    await longOne;
    const then = await changes(token, first.cursor);
    expect(then.tickets.map(({ id }) => id)).toEqual([slow]);
    expect(BigInt(then.cursor)).toBe(BigInt(cursor) + 2n);
  });

  it("un numéro pris n'est visible qu'avec tous les plus petits", async () => {
    const event = await published();
    const ana = await registered(event, "Ana Lopez");
    const bruno = await registered(event, "Bruno Petit");
    const [slow = ""] = ana.ids;
    const [fast = ""] = bruno.ids;
    const { token } = await doorToken(event.sessionId);
    const { cursor } = await loaded(token);

    const gate = opened();
    const numbered = opened();
    // La transaction longue prend son numéro tout de suite, comme au début de
    // son commit, et tient la ligne du curseur.
    const longOne = ctx.prisma.$transaction(
      async (tx) => {
        await cancelInSql(tx, slow);
        await tx.$executeRaw`SET CONSTRAINTS ALL IMMEDIATE`;
        numbered.open();
        await gate.promise;
      },
      { timeout: 10_000 },
    );
    await numbered.promise;
    let fastDone = false;
    const fastOne = ctx.prisma
      .$transaction(async (tx) => cancelInSql(tx, fast))
      .then(() => {
        fastDone = true;
      });
    await new Promise((resolve) => setTimeout(resolve, BLOCKED_MS));
    // Le commit de l'écriture rapide attend la ligne du curseur : elle ne passe pas devant.
    expect(fastDone).toBe(false);
    expect(await changes(token, cursor)).toMatchObject({ tickets: [], cursor });

    gate.open();
    await longOne;
    await fastOne;
    const seen = await changes(token, cursor);
    expect(seen.tickets.map(({ id }) => id)).toEqual([slow, fast]);
    expect(BigInt(seen.cursor)).toBe(BigInt(cursor) + 2n);
  });

  it("une annulation de soirée et des écritures concurrentes ne se bloquent pas", async () => {
    const event = await published(arcs, { capacity: 40 });
    const people = await Promise.all(
      Array.from({ length: 6 }, (_, i) => registered(event, `Invité ${String(i)}`, 2)),
    );
    const tickets = people
      .flatMap(({ ids }) => ids)
      .sort()
      .reverse();
    const { token } = await doorToken(event.sessionId);
    const { cursor } = await loaded(token);

    const answers = await Promise.all([
      ...tickets.slice(0, 4).map((id) => cancelTicket(ctx, id)),
      move(ctx, event.id, "cancel", READY + 1, { reason: "Tempête sur la station" }),
      ...tickets.slice(4, 8).map((id) => cancelTicket(ctx, id)),
      register(ctx, event.slug, body(event)),
    ]);
    expect(answers.map(({ status }) => status).filter((status) => status >= 500)).toEqual([]);

    const remaining = await ctx.prisma.folieEventTicket.count({
      where: { sessionId: event.sessionId, state: "valid" },
    });
    expect(remaining).toBe(0);
    const seen = await changes(token, cursor);
    expect(seen.tickets.every(({ state }) => state === "cancelled")).toBe(true);
    // L'inscription croisée a pu passer avant l'annulation : son billet est annulé avec.
    const all = await ctx.prisma.folieEventTicket.findMany({
      where: { sessionId: event.sessionId },
      select: { id: true },
    });
    expect(seen.tickets.map(({ id }) => id).sort()).toEqual(all.map(({ id }) => id).sort());
    expect(seen.tickets.map(({ id }) => id)).toEqual(expect.arrayContaining(tickets));
  });
});

describe("Folie Events — le mur de la porte", () => {
  it("une autre séance ou une autre société : rien ne paraît", async () => {
    const home = await published();
    const neighbour = await published(arcs, { title: "Disco" });
    const elsewhere = await published(isere, { title: "Rétro" });
    await registered(home, "Ana Lopez");
    await registered(neighbour, "Ana Voisine");
    await registered(elsewhere, "Ana Isère");
    const { token } = await doorToken(home.sessionId);

    const view = await loaded(token);
    expect(view.tickets.map(({ holderName }) => holderName)).toEqual(["Ana Lopez"]);
    const found = jsonBody<FolieEventDoorTicketView[]>(
      await door(token, "search?q=ana").expect(200),
    );
    expect(found.map(({ holderName }) => holderName)).toEqual(["Ana Lopez"]);
    const seen = await changes(token, "0");
    expect(seen.tickets.map(({ holderName }) => holderName)).toEqual(["Ana Lopez"]);
  });

  it("un jeton coupé ou absent : 403 sur chaque route", async () => {
    const event = await published();
    const { id, token } = await doorToken(event.sessionId);
    await door(token, "session").expect(200);
    await ctx.asSub(ADMIN_SUB).post(`${EVENT_ROOT}/door-accesses/${id}/revoke`).expect(204);
    for (const path of ["session", "changes?since=0", "search?q=ana"]) {
      await door(token, path).expect(403);
      await ctx.http().get(`${DOOR}/${path}`).expect(403);
    }
  });
});
