/**
 * E2E des **clés de la billetterie** (`plan-cles-des-billets.md`, lot K1) :
 * créées par le serveur, une par usage même à deux ; un seul trousseau dans
 * l'application ; sans clé utilisable, aucun paiement ne naît, et un paiement
 * confirmé attend son rejeu ; une clé retirée ne sert plus au report d'une
 * séance, mais marque encore entré le billet d'un passage déposé.
 *
 * Les gestes « changer » et « retirer » passent par l'agrégat et son dépôt :
 * leurs routes sont le lot K2. Seule cette suite vide `ticketing_key`, que le
 * harnais garde d'un test à l'autre.
 */
import { randomBytes } from "node:crypto";

import { addDays } from "@lfd/contracts";
import { ModulesContainer } from "@nestjs/core";

import { FirstTicketingKeys } from "../src/folie-event/ticketing/keys/application/first-ticketing-keys.js";
import { AccessTokens } from "../src/folie-event/ticketing/keys/domain/access-tokens.js";
import { TicketingKeysMissingError } from "../src/folie-event/ticketing/keys/domain/key-errors.js";
import { TicketingKeyMaker } from "../src/folie-event/ticketing/keys/domain/ports/ticketing-key-maker.js";
import { TicketingKeyRingRepository } from "../src/folie-event/ticketing/keys/domain/ports/ticketing-key-ring.repository.js";
import { TicketingKeysUpkeep } from "../src/folie-event/ticketing/keys/domain/ports/ticketing-keys-upkeep.js";
import { TicketSigner } from "../src/folie-event/ticketing/keys/domain/ticket-signer.js";
import {
  TICKETING_KEY_PURPOSES,
  type TicketingKeyPurpose,
} from "../src/folie-event/ticketing/keys/domain/ticketing-key.js";
import { TicketingKeyring } from "../src/folie-event/ticketing/keys/infrastructure/ticketing-keyring.js";
import { AesGcmFieldCipher } from "../src/platform/crypto/aes-gcm-field-cipher.js";
import { UnitOfWork } from "../src/platform/database/unit-of-work.js";
import { cardPaid, cardProvidersOverride } from "./card-payments.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, jsonBody, type E2eContext } from "./e2e-harness.js";
import {
  hold,
  linkAccount,
  opened,
  pay,
  paying,
  sellingEvent,
  sweep,
} from "./folie-event-purchases-scene.js";
import {
  accessOf,
  body,
  myTickets,
  nextIp,
  register,
  ticketIdsOf,
} from "./folie-event-registration-scene.js";
import { EVENT_ROOT, eventScene, poster } from "./folie-event-scene.js";
import {
  EVENTS,
  PARTY_DAY,
  READY,
  move,
  read,
  readyEvent,
  type ReadyEvent,
} from "./folie-event-seats-scene.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";

const DOOR = "/folie-event/door";
const DOOR_HEADER = "x-folie-event-door-token";
const BY = "staff-e2e";

let ctx: E2eContext;
let arcs: string;
let image: string;

beforeAll(async () => {
  ctx = await bootstrapE2e({
    overrides: [ADMIN_VERIFIER_OVERRIDE, cardProvidersOverride("pi_fe_keys")],
  });
});
afterAll(async () => {
  // La suite suivante recrée les siennes à son démarrage.
  await ctx.prisma.folieEventTicketingKey.deleteMany();
  await ctx.close();
});
beforeEach(async () => {
  await ctx.reset();
  await ctx.prisma.folieEventTicketingKey.deleteMany();
  await upkeep().refresh();
  ({ arcs } = await eventScene(ctx));
  image = await poster(ctx, 947);
});

const upkeep = () => ctx.app.get(TicketingKeysUpkeep, { strict: false });
const signer = () => ctx.app.get(TicketSigner, { strict: false });
const keys = () => ctx.prisma.folieEventTicketingKey.findMany({ orderBy: { id: "asc" } });

async function keyOf(purpose: TicketingKeyPurpose): Promise<string> {
  const row = await ctx.prisma.folieEventTicketingKey.findFirstOrThrow({
    where: { purpose, withdrawnAt: null },
    orderBy: { id: "desc" },
  });
  return row.id;
}

/** Retire la clé qui sert, comme le fera la route de K2 : agrégat, dépôt, relecture. */
async function withdrawn(purpose: TicketingKeyPurpose): Promise<string> {
  const id = await keyOf(purpose);
  const rings = ctx.app.get(TicketingKeyRingRepository, { strict: false });
  const maker = ctx.app.get(TicketingKeyMaker, { strict: false });
  await ctx.app.get(UnitOfWork, { strict: false }).run(async () => {
    const ring = await rings.loadForUpdate(purpose);
    ring.withdraw(id, maker, { at: new Date(), by: BY });
    await rings.save(ring);
  });
  await upkeep().refresh();
  return id;
}

/** La clé du coffre a changé : plus aucun scellé ne s'ouvre. Rend de quoi la remettre. */
async function vaultKeyLost(): Promise<() => Promise<void>> {
  const kept = await keys();
  const other = new AesGcmFieldCipher(randomBytes(32));
  await ctx.prisma.folieEventTicketingKey.updateMany({
    data: { secretSealed: other.seal("scellé ailleurs") },
  });
  await upkeep().refresh();
  return async () => {
    for (const { id, secretSealed } of kept) {
      await ctx.prisma.folieEventTicketingKey.update({ where: { id }, data: { secretSealed } });
    }
  };
}

async function published(): Promise<ReadyEvent> {
  const event = await readyEvent(ctx, arcs, image, { capacity: 40 });
  await move(ctx, event.id, "publish", READY).expect(204);
  return event;
}

async function doorToken(sessionId: string): Promise<string> {
  const issued = jsonBody<{ openingCode: string }>(
    await ctx
      .asSub(BY)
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

async function deposited(token: string, clientId: string, qr: string): Promise<string | undefined> {
  const answer = await ctx
    .http()
    .post(`${DOOR}/passages`)
    .set("x-lfc-client-ip", nextIp())
    .set(DOOR_HEADER, token)
    .send({
      since: "0",
      passages: [{ clientId, deviceAt: new Date().toISOString(), kind: "ticket_entry", qr }],
    })
    .expect(200);
  return jsonBody<{ results: { outcome: string }[] }>(answer).results[0]?.outcome;
}

describe("Folie Events — les clés de la billetterie", () => {
  it("créées par le serveur, une par usage, même à deux créations simultanées", async () => {
    const first = await keys();
    expect(first.map(({ purpose, createdBy }) => [purpose, createdBy]).sort()).toEqual([
      ["access_link", null],
      ["ticket_qr", null],
    ]);

    await ctx.prisma.folieEventTicketingKey.deleteMany();
    const server = ctx.app.get(FirstTicketingKeys, { strict: false });
    await Promise.all(Array.from({ length: 4 }, () => server.createFor(TICKETING_KEY_PURPOSES)));
    expect((await keys()).map(({ purpose }) => purpose).sort()).toEqual([
      "access_link",
      "ticket_qr",
    ]);
  });

  it("la base refuse une clé de QR sans sa partie publique, et un retrait sans auteur", async () => {
    const id = await keyOf("ticket_qr");
    const change = (data: { publicSpki?: null; withdrawnAt?: Date }) =>
      ctx.prisma.folieEventTicketingKey.update({ where: { id }, data });
    await expect(change({ publicSpki: null })).rejects.toThrow(/ticketing_key_public_for_qr/u);
    await expect(change({ withdrawnAt: new Date() })).rejects.toThrow(
      /ticketing_key_withdrawal_whole/u,
    );
  });

  it("un seul trousseau, et un seul de chaque adaptateur, dans l'application montée", () => {
    const providers = [...ctx.app.get(ModulesContainer).values()].flatMap((module) => [
      ...module.providers.values(),
    ]);
    const mounted = (token: unknown) => providers.filter((one) => one.token === token).length;
    expect([TicketingKeyring, TicketSigner, AccessTokens].map(mounted)).toEqual([1, 1, 1]);
  });

  it("aucun secret, ouvert ou scellé, dans ce que lisent la porte et le public", async () => {
    const event = await published();
    const sent = body(event);
    await register(ctx, event.slug, sent).expect(202);
    const token = await doorToken(event.sessionId);
    const session = await ctx
      .http()
      .get(`${DOOR}/session`)
      .set("x-lfc-client-ip", nextIp())
      .set(DOOR_HEADER, token)
      .expect(200);
    const tickets = await myTickets(ctx, await accessOf(ctx, sent.requestId)).expect(200);
    const rows = await keys();
    const qr = rows.find(({ purpose }) => purpose === "ticket_qr");
    expect(session.body).toMatchObject({
      verificationKeys: [{ kid: qr?.id, spki: qr?.publicSpki }],
    });
    for (const { secretSealed } of rows) {
      expect(`${session.text}${tickets.text}`).not.toContain(secretSealed);
    }
    expect(`${session.text}${tickets.text}`).not.toMatch(/secret|private/iu);
  });

  it("la clé du coffre perdue : payer répond 503 sans rien créer ; remise, tout resert", async () => {
    await linkAccount(ctx, arcs);
    const event = await sellingEvent(ctx, arcs, image, { capacity: 10 });
    const buyer = await opened(ctx, event);
    await hold(ctx, event, buyer, 1).expect(202);
    const restore = await vaultKeyLost();

    const refused = await pay(ctx, buyer).expect(503);
    expect(refused.body).toMatchObject({ code: "folie_event.ticketing.keys_missing" });
    expect(await ctx.prisma.folieEventPurchase.count()).toBe(0);
    expect(await ctx.prisma.cardPayment.count()).toBe(0);
    // Le balayage passe quand même, et ne crée aucune clé de remplacement.
    await sweep(ctx).expect(200);
    expect(await keys()).toHaveLength(2);

    await restore();
    await pay(ctx, buyer).expect(200);
  });

  it("un paiement confirmé pendant une panne échoue en entier ; rejoué, il relit les clés et émet", async () => {
    await linkAccount(ctx, arcs);
    const event = await sellingEvent(ctx, arcs, image, { capacity: 10 });
    const buyer = await paying(ctx, event, 1);
    const restore = await vaultKeyLost();

    await expect(cardPaid(ctx, buyer.providerRef)).rejects.toBeInstanceOf(
      TicketingKeysMissingError,
    );
    const purchase = () =>
      ctx.prisma.folieEventPurchase.findUniqueOrThrow({ where: { id: buyer.purchaseId } });
    expect((await purchase()).state).toBe("open");
    expect(await ctx.prisma.folieEventTicket.count()).toBe(0);

    await restore();
    await cardPaid(ctx, buyer.providerRef);
    expect((await purchase()).state).toBe("paid");
    expect(await ctx.prisma.folieEventTicket.count()).toBe(1);
  });

  it("clé retirée : le passage déposé marque le billet entré, et le QR réémis dit « déjà entré »", async () => {
    const event = await published();
    const sent = body(event);
    await register(ctx, event.slug, sent).expect(202);
    const [ticketId = ""] = await ticketIdsOf(ctx, sent.requestId);
    const token = await doorToken(event.sessionId);
    const oldQr = signer().sign(ticketId);
    const gone = await withdrawn("ticket_qr");

    const session = await ctx
      .http()
      .get(`${DOOR}/session`)
      .set("x-lfc-client-ip", nextIp())
      .set(DOOR_HEADER, token)
      .expect(200);
    const { verificationKeys } = jsonBody<{ verificationKeys: { kid: string }[] }>(session);
    expect(verificationKeys.map(({ kid }) => kid)).toEqual([await keyOf("ticket_qr")]);
    expect(verificationKeys[0]?.kid).not.toBe(gone);

    expect(await deposited(token, "p-1", oldQr)).toBe("admitted");
    const row = await ctx.prisma.folieEventTicket.findUniqueOrThrow({ where: { id: ticketId } });
    expect(row.state).toBe("used");
    const reissued = signer().sign(ticketId);
    expect(reissued).not.toBe(oldQr);
    expect(await deposited(token, "p-2", reissued)).toBe("duplicate");
  });

  it("un report de séance après un retrait signe sous la clé neuve", async () => {
    const event = await published();
    await register(ctx, event.slug, body(event)).expect(202);
    const gone = await withdrawn("ticket_qr");
    await move(ctx, event.id, "pause", (await read(ctx, event.id)).version).expect(204);
    const view = await read(ctx, event.id);
    await ctx
      .asSub(BY)
      .post(`${EVENTS}/${event.id}/sessions/${event.sessionId}/reschedule`)
      .send({
        version: view.version,
        session: {
          day: addDays(PARTY_DAY, 7),
          startTime: "21:00",
          durationMinutes: 240,
          doorsMinutesBefore: 30,
          capacity: 40,
        },
        venueId: view.venue?.id ?? null,
      })
      .expect(204);

    const mail = await ctx.prisma.mailRequest.findFirstOrThrow({
      where: { template: "folie-event.session-rescheduled" },
    });
    // Les données de l'e-mail voyagent par la boîte d'envoi, pas par la demande.
    const demand = await ctx.prisma.outboxMessage.findUniqueOrThrow({
      where: { key: `mail.requested:${mail.idempotencyKey}` },
    });
    const data = JSON.stringify(demand.payload);
    expect(data).toContain(`"${await keyOf("ticket_qr")}.`);
    expect(data).not.toContain(`"${gone}.`);
  });
});
