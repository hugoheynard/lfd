import { DirectUnitOfWork } from "../../../../../platform/database/__tests__/direct-unit-of-work.js";
import { FixedIdGenerator } from "../../../../../platform/id/fixed-id-generator.js";
import { InMemoryGestureIntentLedger } from "../../../../../platform/intent/__tests__/in-memory-gesture-intent.ledger.js";
import { OncePerIntent } from "../../../../../platform/intent/once-per-intent.js";
import { RecordingJournal } from "../../../../../platform/journal/__tests__/recording-journal.js";
import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import type { DoorSession } from "../../../../programme/channels/index.js";
import { Scopes } from "../../../offers/application/__tests__/offer-doubles.js";
import { Names } from "../../../registration/application/__tests__/registration-doubles.js";
import { GuestDesk } from "../../../shared/application/guest-desk.js";
import { DEPOSIT_GRACE_MS, OPENING_VALIDITY_MS } from "../../domain/door-access.js";
import {
  DoorAccessNotFoundError,
  DoorAccessRefusedError,
  DoorEventNotOpenError,
  DoorOpeningAlreadyShownError,
  DoorOpeningNotFoundError,
  DoorSessionNotFoundError,
} from "../../domain/door-errors.js";
import { IssueDoorAccessCommand, IssueDoorAccessHandler } from "../issue-door-access.js";
import { ListDoorAccessesHandler, ListDoorAccessesQuery } from "../list-door-accesses.js";
import { OpenDoorAccessCommand, OpenDoorAccessHandler } from "../open-door-access.js";
import { ResolveDoorPassHandler, ResolveDoorPassQuery } from "../resolve-door-pass.js";
import { RevokeDoorAccessCommand, RevokeDoorAccessHandler } from "../revoke-door-access.js";
import { Accesses, doorSession, NOW, Reader, Secrets, Sessions } from "./door-doubles.js";

function scene(session: DoorSession = doorSession(), companies: readonly string[] = ["arcs"]) {
  const clock = new FixedClock(NOW);
  const journal = new RecordingJournal();
  const accesses = new Accesses();
  const reader = new Reader(accesses);
  const secrets = new Secrets();
  const sessions = new Sessions(session);
  const scopes = new Scopes(companies);
  const desk = new GuestDesk(scopes, new Names(), journal, new DirectUnitOfWork());
  const issuer = new IssueDoorAccessHandler(
    desk,
    sessions,
    accesses,
    secrets,
    new FixedIdGenerator("da"),
    new OncePerIntent(new InMemoryGestureIntentLedger(), clock),
    clock,
  );
  const issue = (key = "k1", label = "Porte B") =>
    issuer.execute(new IssueDoorAccessCommand("s1", label, "staff-1", key));
  const open = (code: string) =>
    new OpenDoorAccessHandler(accesses, secrets, clock).execute(new OpenDoorAccessCommand(code));
  const revoke = (id: string) =>
    new RevokeDoorAccessHandler(desk, accesses, sessions, clock).execute(
      new RevokeDoorAccessCommand(id, "staff-2"),
    );
  const resolve = (token: string | null) =>
    new ResolveDoorPassHandler(reader, secrets, clock).execute(new ResolveDoorPassQuery(token));
  const list = () =>
    new ListDoorAccessesHandler(scopes, sessions, reader, clock).execute(
      new ListDoorAccessesQuery("s1", "staff-1"),
    );
  return { clock, journal, accesses, issue, open, revoke, resolve, list };
}

describe("IssueDoorAccessHandler — ouvrir l'accès d'un téléphone", () => {
  it("rend le code une fois, n'en garde que l'empreinte, et l'inscrit au journal sans lui", async () => {
    const { issue, accesses, journal } = scene();
    const issued = await issue();
    expect(issued.openingCode).toBe("code-1");
    expect(issued.openingExpiresAt).toBe(
      new Date(NOW.getTime() + OPENING_VALIDITY_MS).toISOString(),
    );
    expect(accesses.storedOf(issued.id)).toMatchObject({
      openingHash: "#code-1",
      createdBy: "staff-1",
    });
    expect(journal.facts).toHaveLength(1);
    expect(journal.facts[0]).toMatchObject({
      type: "folie_event_door_access.issued",
      subjectId: issued.id,
      payload: { subjectLabel: "Porte B", eventId: "e1", sessionId: "s1", eventTitle: "Années 80" },
    });
    expect(JSON.stringify(journal.facts)).not.toContain("code-1");
  });

  it("refuse le rejeu de la même intention sans recréer d'accès", async () => {
    const { issue, accesses } = scene();
    await issue("k1");
    await expect(issue("k1")).rejects.toBeInstanceOf(DoorOpeningAlreadyShownError);
    expect(accesses.rows.size).toBe(1);
  });

  it("répond 404 à une séance hors du mur", async () => {
    const { issue, accesses } = scene(doorSession(), ["isere"]);
    await expect(issue()).rejects.toBeInstanceOf(DoorSessionNotFoundError);
    expect(accesses.rows.size).toBe(0);
  });

  it("refuse un événement ni publié ni suspendu", async () => {
    const { issue } = scene(doorSession({ status: "closed" }));
    await expect(issue()).rejects.toBeInstanceOf(DoorEventNotOpenError);
  });
});

describe("OpenDoorAccessHandler — le téléphone lit le code", () => {
  it("rend un jeton qui reconnaît le téléphone ; le même code ne s'ouvre plus", async () => {
    const { issue, open, resolve } = scene();
    const { id, openingCode } = await issue();
    const opened = await open(openingCode);
    expect(opened.token).toBe(`${id}.secret-2`);
    await expect(open(openingCode)).rejects.toBeInstanceOf(DoorOpeningNotFoundError);
    expect(await resolve(opened.token)).toMatchObject({
      accessId: id,
      legalEntityId: "arcs",
      sessionId: "s1",
      rights: { scan: true, deposit: true },
    });
  });

  it("répond le même 404 à un code faux et à un code expiré", async () => {
    const { issue, open, clock } = scene();
    const { openingCode } = await issue();
    await expect(open("faux")).rejects.toBeInstanceOf(DoorOpeningNotFoundError);
    clock.set(new Date(NOW.getTime() + OPENING_VALIDITY_MS));
    await expect(open(openingCode)).rejects.toBeInstanceOf(DoorOpeningNotFoundError);
  });
});

describe("ResolveDoorPassHandler et RevokeDoorAccessHandler", () => {
  it("refuse un jeton absent, mal formé, au mauvais secret, ou d'un accès coupé", async () => {
    const { issue, open, resolve, revoke, journal } = scene();
    const { id, openingCode } = await issue();
    const { token } = await open(openingCode);
    for (const bad of [null, "sans-point", `${id}.mauvais`, `inconnu.secret-2`]) {
      await expect(resolve(bad)).rejects.toBeInstanceOf(DoorAccessRefusedError);
    }
    await revoke(id);
    await revoke(id);
    await expect(resolve(token)).rejects.toBeInstanceOf(DoorAccessRefusedError);
    expect(journal.facts.map(({ type }) => type)).toEqual([
      "folie_event_door_access.issued",
      "folie_event_door_access.revoked",
    ]);
  });

  it("répond 404 à la coupure d'un accès inconnu", async () => {
    const { revoke } = scene();
    await expect(revoke("da-inconnu")).rejects.toBeInstanceOf(DoorAccessNotFoundError);
  });

  it("la liste dit l'état de chaque accès à l'heure du serveur", async () => {
    const { issue, open, list, clock } = scene();
    const first = await issue("k1", "Porte A");
    await issue("k2", "Porte B");
    await open(first.openingCode);
    clock.set(new Date(NOW.getTime() + OPENING_VALIDITY_MS));
    const states = (await list()).map(({ label, state }) => [label, state]);
    expect(states).toEqual(
      expect.arrayContaining([
        ["Porte A", "opened"],
        ["Porte B", "expired"],
      ]),
    );
  });
});

describe("ResolveDoorPassHandler — la fenêtre du jeton, à la milliseconde", () => {
  const SESSION_END = doorSession().endsAt;

  async function opened() {
    const s = scene();
    const { id, openingCode } = await s.issue();
    const { token } = await s.open(openingCode);
    return { ...s, id, token };
  }

  it("rend les droits de scan jusqu'à `scan_until` exclu, puis ceux de dépôt seuls", async () => {
    const { resolve, token, clock } = await opened();
    clock.set(new Date(SESSION_END.getTime() - 1));
    expect((await resolve(token)).rights).toEqual({ scan: true, deposit: true });
    clock.set(SESSION_END);
    expect((await resolve(token)).rights).toEqual({ scan: false, deposit: true });
  });

  it("le dépôt vaut jusqu'à `deposit_until` exclu : la veille passe, le jour même est refusé", async () => {
    const { resolve, token, clock } = await opened();
    const end = new Date(SESSION_END.getTime() + DEPOSIT_GRACE_MS);
    clock.set(new Date(end.getTime() - 1));
    expect((await resolve(token)).rights).toEqual({ scan: false, deposit: true });
    clock.set(end);
    await expect(resolve(token)).rejects.toBeInstanceOf(DoorAccessRefusedError);
  });

  it("un jeton mal découpé est refusé : point en tête, point en queue, vide", async () => {
    const { resolve, id, token } = await opened();
    const secret = token.slice(id.length + 1);
    for (const bad of ["", ".", `.${secret}`, `${id}.`, ` ${token}`]) {
      await expect(resolve(bad)).rejects.toBeInstanceOf(DoorAccessRefusedError);
    }
  });

  it("un accès jamais ouvert n'a pas de secret : aucun jeton ne le reconnaît", async () => {
    const { resolve, issue } = scene();
    const { id } = await issue();
    await expect(resolve(`${id}.`)).rejects.toBeInstanceOf(DoorAccessRefusedError);
    await expect(resolve(`${id}.x`)).rejects.toBeInstanceOf(DoorAccessRefusedError);
  });
});
