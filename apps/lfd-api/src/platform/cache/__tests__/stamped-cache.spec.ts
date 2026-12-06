import { runWithRequestContext } from "../../context/request-context.store.js";
import { runInTransaction } from "../../database/transaction.store.js";
import { RecordingCacheOutcomes } from "../../metrics/__tests__/metrics-doubles.js";
import { StampedCacheMisdeclaredError } from "../cache-errors.js";
import { LruStampedStores } from "../lru-stamped-store.js";
import type { StampedCache } from "../stamped-cache.js";
import { StampedCaches } from "../stamped-caches.js";
import { InMemoryStampSource, ManualStampFeed, ManualWriteSignal } from "./cache-doubles.js";

/** Un registre de test : un sujet, une table jetable. */
const SUBJECTS = [
  { subject: "widgets", tables: [{ schema: "public", table: "widgets" }] },
  { subject: "gadgets", tables: [{ schema: "public", table: "gadgets" }] },
];

const NOW = new Date(0);

function inRequest<T>(work: () => Promise<T>): Promise<T> {
  return runWithRequestContext({ now: NOW, traceId: "t" }, work);
}

function setup(): {
  readonly events: string[];
  readonly source: InMemoryStampSource;
  readonly signal: ManualWriteSignal;
  readonly outcomes: RecordingCacheOutcomes;
  readonly caches: StampedCaches;
  readonly widgets: StampedCache<string, string>;
  readonly rows: Map<string, string>;
} {
  const events: string[] = [];
  const source = new InMemoryStampSource(events);
  source.stamps.set("widgets", "1");
  source.stamps.set("gadgets", "7");
  const signal = new ManualWriteSignal();
  const outcomes = new RecordingCacheOutcomes();
  const caches = new StampedCaches(
    SUBJECTS,
    source,
    signal,
    new LruStampedStores(),
    outcomes,
    new ManualStampFeed(),
  );
  const rows = new Map([["a", "A v1"]]);
  const widgets = caches.create({
    subject: "widgets",
    audience: "staff",
    capacity: 10,
    load: (id: string) => {
      events.push("load");
      return Promise.resolve(rows.get(id) ?? "absent");
    },
  });
  return { events, source, signal, outcomes, caches, widgets, rows };
}

describe("StampedCache", () => {
  it("lit l'estampille AVANT de charger, et range sous l'estampille lue avant", async () => {
    const { events, widgets, source, rows } = setup();
    expect(await widgets.get("a")).toBe("A v1");
    expect(events).toEqual(["stamp", "load"]);
    // La donnée change sans que l'estampille bouge : la réponse gardée reste servie
    // (c'est l'estampille, et elle seule, qui dit qu'une écriture est passée).
    rows.set("a", "A v2");
    expect(await widgets.get("a")).toBe("A v1");
    source.stamps.set("widgets", "2");
    expect(await widgets.get("a")).toBe("A v2");
  });

  it("compte ses issues : miss, hit, puis stale quand l'estampille a bougé", async () => {
    const { widgets, source, outcomes } = setup();
    await widgets.get("a");
    await widgets.get("a");
    source.stamps.set("widgets", "2");
    await widgets.get("a");
    expect(outcomes.recorded).toEqual([
      "widgets/staff:miss",
      "widgets/staff:hit",
      "widgets/staff:stale",
    ]);
  });

  it("ne lit les estampilles qu'une fois par requête, tous les sujets à la fois", async () => {
    const { widgets, source, caches } = setup();
    caches.create({
      subject: "gadgets",
      audience: "public",
      capacity: 1,
      load: () => Promise.resolve(0),
    });
    await inRequest(async () => {
      await widgets.get("a");
      await widgets.get("b");
      source.stamps.set("widgets", "2");
      await widgets.get("a");
    });
    expect(source.reads).toEqual([["widgets", "gadgets"]]);
  });

  it("garde l'estampille le temps de la requête : une écriture d'ailleurs n'y est pas vue", async () => {
    const { widgets, source, rows } = setup();
    await inRequest(async () => {
      expect(await widgets.get("a")).toBe("A v1");
      rows.set("a", "A v2");
      source.stamps.set("widgets", "2");
      expect(await widgets.get("a")).toBe("A v1");
    });
    expect(await inRequest(() => widgets.get("a"))).toBe("A v2");
  });

  it("oublie l'estampille dès qu'une écriture passe dans la requête : la requête voit sa propre écriture", async () => {
    const { widgets, source, rows, signal } = setup();
    await inRequest(async () => {
      expect(await widgets.get("a")).toBe("A v1");
      rows.set("a", "A v2");
      source.stamps.set("widgets", "2");
      signal.write();
      expect(await widgets.get("a")).toBe("A v2");
    });
    expect(source.reads).toHaveLength(2);
  });

  it("hors requête, relit l'estampille à chaque appel", async () => {
    const { widgets, source } = setup();
    await widgets.get("a");
    await widgets.get("a");
    expect(source.reads).toEqual([["widgets"], ["widgets"]]);
  });

  it("dans une transaction, ne sert rien de la mémoire et charge en base", async () => {
    const { widgets, source, events, outcomes, rows } = setup();
    await widgets.get("a");
    rows.set("a", "A v2");
    const read = await runInTransaction({}, () => widgets.get("a"));
    expect(read).toBe("A v2");
    expect(source.reads).toHaveLength(1);
    expect(events).toEqual(["stamp", "load", "load"]);
    expect(outcomes.recorded.at(-1)).toBe("widgets/staff:in-transaction");
  });

  it("ne garde rien sous un sujet sans ligne en base", async () => {
    const { widgets, source, events, outcomes } = setup();
    source.stamps.delete("widgets");
    await widgets.get("a");
    await widgets.get("a");
    expect(events.filter((event) => event === "load")).toHaveLength(2);
    expect(outcomes.recorded).toEqual(["widgets/staff:unstamped", "widgets/staff:unstamped"]);
  });

  it("forgetAll() vide tous les caches du registre", async () => {
    const { widgets, caches, rows } = setup();
    await widgets.get("a");
    rows.set("a", "A v2");
    await caches.forgetAll();
    expect(await widgets.get("a")).toBe("A v2");
  });

  it("sépare les audiences d'un même sujet", async () => {
    const { caches } = setup();
    const forStaff = caches.create({
      subject: "widgets",
      audience: "staff",
      capacity: 5,
      load: () => Promise.resolve("staff"),
    });
    const forPublic = caches.create({
      subject: "widgets",
      audience: "public",
      capacity: 5,
      load: () => Promise.resolve("public"),
    });
    expect(await forStaff.get("a")).toBe("staff");
    expect(await forPublic.get("a")).toBe("public");
  });

  it("refuse un sujet absent du registre", () => {
    const { caches } = setup();
    expect(() =>
      caches.create({
        subject: "inconnu",
        audience: "staff",
        capacity: 1,
        load: () => Promise.resolve(1),
      }),
    ).toThrow(StampedCacheMisdeclaredError);
  });

  it("refuse une capacité qui n'est pas un entier positif", () => {
    const { caches } = setup();
    for (const capacity of [0, -1, 1.5]) {
      expect(() =>
        caches.create({
          subject: "widgets",
          audience: "staff",
          capacity,
          load: () => Promise.resolve(1),
        }),
      ).toThrow(StampedCacheMisdeclaredError);
    }
  });

  it("laisse remonter l'erreur du chargement telle quelle", async () => {
    const { caches } = setup();
    const failure = new TypeError("absent");
    const failing = caches.create({
      subject: "widgets",
      audience: "staff",
      capacity: 1,
      load: () => Promise.reject(failure),
    });
    await expect(failing.get("a")).rejects.toBe(failure);
  });
});

describe("StampedCache.getMany", () => {
  function many(): {
    readonly source: InMemoryStampSource;
    readonly outcomes: RecordingCacheOutcomes;
    readonly asked: (readonly string[])[];
    readonly gadgets: StampedCache<string, string>;
  } {
    const source = new InMemoryStampSource();
    source.stamps.set("gadgets", "7");
    const outcomes = new RecordingCacheOutcomes();
    const caches = new StampedCaches(
      SUBJECTS,
      source,
      new ManualWriteSignal(),
      new LruStampedStores(),
      outcomes,
      new ManualStampFeed(),
    );
    const asked: (readonly string[])[] = [];
    const gadgets = caches.create({
      subject: "gadgets",
      audience: "staff",
      capacity: 10,
      load: (id: string) => Promise.resolve(`${id} seul`),
      loadMany: (ids: readonly string[]) => {
        asked.push(ids);
        return Promise.resolve(new Map(ids.map((id) => [id, `${id} v7`])));
      },
    });
    return { source, outcomes, asked, gadgets };
  }

  it("une liste coûte une lecture, et ce qui est gardé ne se relit pas", async () => {
    const { asked, gadgets } = many();
    expect([...(await gadgets.getMany(["a", "b", "a"])).entries()]).toEqual([
      ["a", "a v7"],
      ["b", "b v7"],
    ]);
    await gadgets.getMany(["a", "b", "c"]);
    expect(asked).toEqual([["a", "b"], ["c"]]);
  });

  it("une estampille qui bouge relit toute la liste, en une lecture", async () => {
    const { asked, gadgets, source } = many();
    await gadgets.getMany(["a", "b"]);
    source.stamps.set("gadgets", "8");
    await gadgets.getMany(["a", "b"]);
    expect(asked).toEqual([
      ["a", "b"],
      ["a", "b"],
    ]);
  });

  it("dans une transaction, charge en base sans rien garder", async () => {
    const { asked, gadgets } = many();
    await runInTransaction({}, () => gadgets.getMany(["a"]));
    await gadgets.getMany(["a"]);
    expect(asked).toEqual([["a"], ["a"]]);
  });

  it("refuse une liste sur un cache qui ne déclare pas `loadMany`", async () => {
    const { widgets } = setup();
    await expect(widgets.getMany(["a"])).rejects.toBeInstanceOf(StampedCacheMisdeclaredError);
  });

  it("une liste vide ne lit rien, pas même l'estampille", async () => {
    const { asked, gadgets, source } = many();
    expect((await gadgets.getMany([])).size).toBe(0);
    expect(source.reads).toEqual([]);
    expect(asked).toEqual([]);
  });
});
