import { StampedBatchIncompleteError } from "../cache-errors.js";
import { LruStampedStore } from "../lru-stamped-store.js";

/** Une promesse qu'on résout ou rejette à la main. */
function deferred<T>(): {
  readonly promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (cause: unknown) => void;
} {
  let resolve: (value: T) => void = () => undefined;
  let reject: (cause: unknown) => void = () => undefined;
  const promise = new Promise<T>((ok, ko) => {
    resolve = ok;
    reject = ko;
  });
  return { promise, resolve, reject };
}

describe("LruStampedStore", () => {
  it("partage une seule recharge entre des appels simultanés de la même clé", async () => {
    const store = new LruStampedStore(10);
    const pending = deferred<string>();
    let loads = 0;
    const load = (): Promise<string> => {
      loads += 1;
      return pending.promise;
    };
    const calls = [1, 2, 3, 4, 5].map(() => store.getOrLoad("k", load));
    pending.resolve("v");
    const results = await Promise.all(calls);
    expect(loads).toBe(1);
    expect(results.map((result) => result.value)).toEqual(["v", "v", "v", "v", "v"]);
    expect(results.filter((result) => result.loaded)).toHaveLength(1);
  });

  it("sert la réponse rangée sans recharger", async () => {
    const store = new LruStampedStore(10);
    await store.getOrLoad("k", () => Promise.resolve(1));
    const again = await store.getOrLoad("k", () => Promise.resolve(2));
    expect(again).toEqual({ value: 1, loaded: false });
  });

  it("garde une réponse `undefined` comme une autre", async () => {
    const store = new LruStampedStore(10);
    await store.getOrLoad("k", () => Promise.resolve(undefined));
    expect(await store.getOrLoad("k", () => Promise.resolve("autre"))).toEqual({
      value: undefined,
      loaded: false,
    });
  });

  it("évince la plus ancienne au-delà de la capacité", async () => {
    const store = new LruStampedStore(2);
    await store.getOrLoad("a", () => Promise.resolve("a1"));
    await store.getOrLoad("b", () => Promise.resolve("b1"));
    await store.getOrLoad("c", () => Promise.resolve("c1"));
    expect(await store.getOrLoad("a", () => Promise.resolve("a2"))).toEqual({
      value: "a2",
      loaded: true,
    });
    expect((await store.getOrLoad("c", () => Promise.resolve("c2"))).loaded).toBe(false);
  });

  it("ne range rien quand le chargement échoue, et laisse l'appel suivant retenter", async () => {
    const store = new LruStampedStore(10);
    const failure = new TypeError("base injoignable");
    await expect(store.getOrLoad("k", () => Promise.reject(failure))).rejects.toBe(failure);
    expect(await store.getOrLoad("k", () => Promise.resolve("v"))).toEqual({
      value: "v",
      loaded: true,
    });
  });

  it("rend la même erreur aux appels qui attendaient la recharge ratée", async () => {
    const store = new LruStampedStore(10);
    const pending = deferred<string>();
    const first = store.getOrLoad("k", () => pending.promise);
    const second = store.getOrLoad("k", () => Promise.resolve("jamais"));
    const failure = new TypeError("base injoignable");
    pending.reject(failure);
    await expect(first).rejects.toBe(failure);
    await expect(second).rejects.toBe(failure);
  });

  it("ne range pas une recharge partie avant un `clear()`", async () => {
    const store = new LruStampedStore(10);
    const pending = deferred<string>();
    const before = store.getOrLoad("k", () => pending.promise);
    await store.clear();
    pending.resolve("d'avant");
    await before;
    expect(await store.getOrLoad("k", () => Promise.resolve("d'après"))).toEqual({
      value: "d'après",
      loaded: true,
    });
  });
});

describe("LruStampedStore.getOrLoadMany", () => {
  it("charge toutes les clés manquantes en UNE lecture, et sert ensuite sans recharger", async () => {
    const store = new LruStampedStore(10);
    const asked: (readonly string[])[] = [];
    const loadMany = (missing: readonly string[]): Promise<ReadonlyMap<string, string>> => {
      asked.push(missing);
      return Promise.resolve(new Map(missing.map((key) => [key, key.toUpperCase()])));
    };

    const first = await store.getOrLoadMany(["a", "b", "c", "a"], loadMany);
    const second = await store.getOrLoadMany(["a", "b", "d"], loadMany);

    expect(asked).toEqual([["a", "b", "c"], ["d"]]);
    expect([...first.values()].map((answer) => answer.value)).toEqual(["A", "B", "C"]);
    expect(second.get("a")).toEqual({ value: "A", loaded: false });
    expect(second.get("d")).toEqual({ value: "D", loaded: true });
  });

  it("attend une recharge en vol au lieu de relire la clé", async () => {
    const store = new LruStampedStore(10);
    const pending = deferred<string>();
    const single = store.getOrLoad("a", () => pending.promise);
    const asked: (readonly string[])[] = [];
    const many = store.getOrLoadMany(["a", "b"], (missing) => {
      asked.push(missing);
      return Promise.resolve(new Map(missing.map((key) => [key, `${key}!`])));
    });
    pending.resolve("a?");

    expect((await single).value).toBe("a?");
    expect((await many).get("a")).toEqual({ value: "a?", loaded: false });
    expect(asked).toEqual([["b"]]);
  });

  it("refuse un chargement qui oublie une clé, et ne range rien", async () => {
    const store = new LruStampedStore(10);
    await expect(
      store.getOrLoadMany(["a", "b"], () => Promise.resolve(new Map([["a", "A"]]))),
    ).rejects.toBeInstanceOf(StampedBatchIncompleteError);
    const again = await store.getOrLoadMany(["a"], () => Promise.resolve(new Map([["a", "A2"]])));
    expect(again.get("a")).toEqual({ value: "A2", loaded: true });
  });

  it("ne range rien quand le chargement échoue, et laisse l'appel suivant retenter", async () => {
    const store = new LruStampedStore(10);
    await expect(
      store.getOrLoadMany(["a"], () => Promise.reject(new RangeError("panne"))),
    ).rejects.toBeInstanceOf(RangeError);
    const again = await store.getOrLoadMany(["a"], () => Promise.resolve(new Map([["a", "A"]])));
    expect(again.get("a")).toEqual({ value: "A", loaded: true });
  });

  it("ne garde pas ce que `keep` refuse", async () => {
    const store = new LruStampedStore(10);
    const loadMany = (missing: readonly string[]): Promise<ReadonlyMap<string, string | null>> =>
      Promise.resolve(new Map(missing.map((key) => [key, null])));
    await store.getOrLoadMany(["a"], loadMany, (value) => value !== null);
    const again = await store.getOrLoadMany(["a"], loadMany, (value) => value !== null);
    expect(again.get("a")).toEqual({ value: null, loaded: true });
  });
});
