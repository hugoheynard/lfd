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
