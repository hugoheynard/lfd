import { RecordingCacheOutcomes } from "../../metrics/__tests__/metrics-doubles.js";
import { FixedWallClock } from "../../time/fixed-wall-clock.js";
import {
  HEALTHY_WINDOW_MS,
  HEARTBEAT_EVERY_MS,
  RECONNECT_MAX_MS,
  StampListener,
  parsePayload,
} from "../stamp-listener.js";
import { ManualFeedTimers, ScriptedListenConnections, settle } from "./listen-doubles.js";

const READ_ALL = "cache_stamps";

function setup(): {
  readonly listener: StampListener;
  readonly connections: ScriptedListenConnections;
  readonly timers: ManualFeedTimers;
  readonly clock: FixedWallClock;
  readonly outcomes: RecordingCacheOutcomes;
} {
  const connections = new ScriptedListenConnections();
  const timers = new ManualFeedTimers();
  const clock = new FixedWallClock(new Date(0));
  const outcomes = new RecordingCacheOutcomes();
  const listener = new StampListener({ connections, timers, wallClock: clock, outcomes });
  return { listener, connections, timers, clock, outcomes };
}

/** Démarre et mène l'écoute jusqu'à « saine », estampilles de départ données. */
async function healthy(
  rows: readonly { subject: string; value: string }[],
): Promise<ReturnType<typeof setup>> {
  const context = setup();
  context.listener.start();
  await settle();
  context.connections.last().answer(`FROM "public"."${READ_ALL}"`, rows);
  await settle();
  return context;
}

describe("StampListener — l'écoute des estampilles", () => {
  it("LISTEN d'abord, puis la relecture, puis seulement « saine »", async () => {
    const { listener, connections } = setup();
    listener.start();
    await settle();
    const connection = connections.last();
    expect(connection.log[0]).toBe("LISTEN cache_stamps");
    expect(connection.log.at(-1)).toContain(READ_ALL);
    // Relecture en cours : rien n'est cru.
    expect(listener.latest("staff")).toBeNull();
    connection.answer(READ_ALL, [{ subject: "staff", value: "3" }]);
    await settle();
    expect(listener.latest("staff")).toBe("3");
  });

  it("une notification arrivée PENDANT la relecture n'est pas perdue", async () => {
    const { listener, connections } = setup();
    listener.start();
    await settle();
    const connection = connections.last();
    connection.emit("staff:5");
    // La relecture a commencé avant la validation de 5 : elle rend 4.
    connection.answer(READ_ALL, [{ subject: "staff", value: "4" }]);
    await settle();
    expect(listener.latest("staff")).toBe("5");
  });

  it("monte à la notification, et ignore une notification en retard", async () => {
    const { listener, connections } = await healthy([{ subject: "staff", value: "10" }]);
    connections.last().emit("staff:9");
    expect(listener.latest("staff")).toBe("10");
    connections.last().emit("staff:11");
    expect(listener.latest("staff")).toBe("11");
  });

  it("compare en BigInt, jamais en chaîne : 9 < 10", async () => {
    const { listener, connections } = await healthy([{ subject: "staff", value: "9" }]);
    connections.last().emit("staff:10");
    expect(listener.latest("staff")).toBe("10");
    connections.last().emit("staff:12345678901234567890");
    expect(listener.latest("staff")).toBe("12345678901234567890");
  });

  it("ignore une charge illisible", async () => {
    const { listener, connections } = await healthy([{ subject: "staff", value: "2" }]);
    connections.last().emit("staff:abc");
    connections.last().emit("staff");
    expect(listener.latest("staff")).toBe("2");
    expect(parsePayload("a:b:7")).toEqual({ subject: "a:b", value: 7n });
  });

  it("connexion à moitié ouverte : un battement sans réponse rend l'écoute douteuse", async () => {
    const { listener, connections, timers, clock } = await healthy([
      { subject: "staff", value: "1" },
    ]);
    const connection = connections.last();
    connection.autoAnswer.delete("SELECT 1");
    clock.advanceMs(HEARTBEAT_EVERY_MS);
    timers.fire(HEARTBEAT_EVERY_MS);
    await settle();
    // Le battement pend sans erreur : la fenêtre seule rend l'écoute douteuse.
    expect(listener.latest("staff")).toBe("1");
    clock.advanceMs(HEALTHY_WINDOW_MS - HEARTBEAT_EVERY_MS);
    expect(listener.latest("staff")).toBeNull();
    // Le délai du battement le rejette : la connexion est fermée, on retente.
    connection.fail("SELECT 1");
    await settle();
    expect(connection.closed).toBe(true);
    expect(timers.pending()).toContain(1_000);
  });

  it("un battement réussi garde l'écoute saine au-delà de 10 s", async () => {
    const { listener, timers, clock } = await healthy([{ subject: "staff", value: "1" }]);
    clock.advanceMs(HEARTBEAT_EVERY_MS);
    timers.fire(HEARTBEAT_EVERY_MS);
    await settle();
    clock.advanceMs(HEARTBEAT_EVERY_MS);
    expect(listener.latest("staff")).toBe("1");
  });

  it("coupure : douteuse, reconnexion de 1 s à 30 s, relecture avant de refaire confiance", async () => {
    const { listener, connections, timers } = await healthy([{ subject: "staff", value: "1" }]);
    connections.refuse = 6;
    connections.last().drop();
    expect(listener.latest("staff")).toBeNull();
    const delays: number[] = [];
    for (let attempt = 0; attempt < 7; attempt += 1) {
      const delay =
        timers.pending().filter((ms) => ms !== HEARTBEAT_EVERY_MS && ms !== 30_000)[0] ??
        RECONNECT_MAX_MS;
      delays.push(delay);
      timers.fire(delay);
      await settle();
    }
    expect(delays).toEqual([1_000, 2_000, 4_000, 8_000, 16_000, 30_000, 30_000]);
    const reopened = connections.last();
    expect(listener.latest("staff")).toBeNull();
    reopened.answer(READ_ALL, [{ subject: "staff", value: "7" }]);
    await settle();
    expect(listener.latest("staff")).toBe("7");
    expect(listener.status().reconnections).toBe(7);
  });

  it("le démarrage ne dépend pas de l'écoute : une ouverture refusée ne lève rien", async () => {
    const { listener, connections, timers } = setup();
    connections.refuse = 1;
    expect(() => listener.start()).not.toThrow();
    await settle();
    expect(listener.latest("staff")).toBeNull();
    expect(timers.pending()).toContain(1_000);
  });

  it("forget() vide, purge ce qui était en route, puis relit : un compteur redescendu est cru", async () => {
    const { listener, connections } = await healthy([{ subject: "staff", value: "57" }]);
    const connection = connections.last();
    const forgetting = listener.forget();
    connection.emit("staff:58");
    await settle();
    connection.answer(READ_ALL, [{ subject: "staff", value: "2" }]);
    await forgetting;
    expect(listener.latest("staff")).toBe("2");
  });

  it("sans adresse d'écoute : éteinte, aucune connexion, l'API démarre quand même", async () => {
    const { listener, connections, outcomes } = setup();
    connections.isConfigured = false;
    expect(() => listener.start()).not.toThrow();
    await settle();
    expect(connections.opened).toEqual([]);
    expect(listener.latest("staff")).toBeNull();
    expect(listener.status().state).toBe("off");
    expect(outcomes.recorded).toContain("stamp-feed:off");
  });

  it("dit son état : douteuse en route, saine après la relecture", async () => {
    const { listener, connections } = setup();
    listener.start();
    await settle();
    expect(listener.status().state).toBe("doubtful");
    connections.last().answer(READ_ALL, []);
    await settle();
    expect(listener.status()).toMatchObject({ state: "healthy", reconnections: 0 });
  });

  it("stop() ferme la connexion et n'en rouvre plus", async () => {
    const { listener, connections, timers } = await healthy([]);
    await listener.stop();
    expect(connections.last().closed).toBe(true);
    connections.last().drop();
    expect(timers.pending().filter((ms) => ms === 1_000)).toEqual([]);
  });
});
