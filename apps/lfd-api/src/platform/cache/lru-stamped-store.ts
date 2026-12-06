import { Injectable } from "@nestjs/common";
import { LRUCache } from "lru-cache";

import { StampedBatchIncompleteError } from "./cache-errors.js";
import { StampedStore, StampedStores } from "./stamped-store.js";

/** Une réponse rangée, mise en boîte : `lru-cache` refuse `undefined`, une lecture peut le rendre. */
interface Boxed<V> {
  readonly value: V;
}

/**
 * {@link StampedStore} dans la mémoire de l'instance : un `LRUCache` borné à
 * la capacité du cache, et la table des recharges en vol.
 *
 * - **Pas de durée de vie** : la clé porte l'estampille, une écriture la fait
 *   changer, et l'ancienne sort par éviction.
 * - **Une recharge par clé** : les appels simultanés d'une même clé partagent
 *   la même promesse. Une recharge qui échoue quitte la table et ne range
 *   rien : l'appel suivant retente.
 */
export class LruStampedStore extends StampedStore {
  private readonly kept: LRUCache<string, Boxed<unknown>>;
  private readonly inFlight = new Map<string, Promise<Boxed<unknown>>>();
  /** Monte à chaque `clear()` : une recharge partie avant ne range plus rien. */
  private generation = 0;

  constructor(capacity: number) {
    super();
    this.kept = new LRUCache<string, Boxed<unknown>>({ max: capacity });
  }

  async getOrLoad<V>(
    key: string,
    load: () => Promise<V>,
    keep: (value: V) => boolean = () => true,
  ): Promise<{ readonly value: V; readonly loaded: boolean }> {
    const kept = this.kept.get(key) as Boxed<V> | undefined;
    if (kept !== undefined) {
      return { value: kept.value, loaded: false };
    }
    const pending = this.inFlight.get(key) as Promise<Boxed<V>> | undefined;
    if (pending !== undefined) {
      return { value: (await pending).value, loaded: false };
    }
    const loading = this.loadAndKeep(key, load, keep);
    this.inFlight.set(key, loading);
    return { value: (await loading).value, loaded: true };
  }

  async getOrLoadMany<V>(
    keys: readonly string[],
    loadMany: (missing: readonly string[]) => Promise<ReadonlyMap<string, V>>,
    keep: (value: V) => boolean = () => true,
  ): Promise<ReadonlyMap<string, { readonly value: V; readonly loaded: boolean }>> {
    const answers = new Map<string, { readonly value: V; readonly loaded: boolean }>();
    const awaited: Promise<void>[] = [];
    const missing: string[] = [];
    for (const key of new Set(keys)) {
      const kept = this.kept.get(key) as Boxed<V> | undefined;
      const pending = this.inFlight.get(key) as Promise<Boxed<V>> | undefined;
      if (kept !== undefined) {
        answers.set(key, { value: kept.value, loaded: false });
      } else if (pending !== undefined) {
        awaited.push(
          pending.then((boxed) => void answers.set(key, { value: boxed.value, loaded: false })),
        );
      } else {
        missing.push(key);
      }
    }
    if (missing.length > 0) {
      awaited.push(this.loadManyAndKeep(missing, loadMany, keep, answers));
    }
    await Promise.all(awaited);
    return answers;
  }

  clear(): Promise<void> {
    this.generation += 1;
    this.kept.clear();
    this.inFlight.clear();
    return Promise.resolve();
  }

  /**
   * Charge les clés manquantes en un appel ; chacune est « en vol » le temps
   * du chargement, pour qu'un appel simultané l'attende au lieu de la relire.
   */
  private async loadManyAndKeep<V>(
    missing: readonly string[],
    loadMany: (missing: readonly string[]) => Promise<ReadonlyMap<string, V>>,
    keep: (value: V) => boolean,
    answers: Map<string, { readonly value: V; readonly loaded: boolean }>,
  ): Promise<void> {
    const generation = this.generation;
    const batch = loadMany(missing);
    const boxes = new Map(
      missing.map((key) => [
        key,
        batch.then((found): Boxed<V> => {
          if (!found.has(key)) {
            throw new StampedBatchIncompleteError(key);
          }
          return { value: found.get(key) as V };
        }),
      ]),
    );
    for (const [key, box] of boxes) {
      this.inFlight.set(key, box);
      // Une recharge ratée est rendue à son appelant ; celui qui attend en vol
      // la reçoit aussi. Ici, on ne fait que libérer la place.
      void box.catch(() => undefined);
    }
    try {
      // Tout le lot d'abord : un lot incomplet ou raté ne range RIEN, pas
      // même les clés qu'il a rendues.
      const loaded = await Promise.all(
        [...boxes].map(async ([key, box]) => [key, await box] as const),
      );
      for (const [key, boxed] of loaded) {
        if (generation === this.generation && keep(boxed.value)) {
          this.kept.set(key, boxed);
        }
        answers.set(key, { value: boxed.value, loaded: true });
      }
    } finally {
      if (generation === this.generation) {
        for (const key of missing) {
          this.inFlight.delete(key);
        }
      }
    }
  }

  private async loadAndKeep<V>(
    key: string,
    load: () => Promise<V>,
    keep: (value: V) => boolean,
  ): Promise<Boxed<V>> {
    const generation = this.generation;
    try {
      const boxed: Boxed<V> = { value: await load() };
      if (generation === this.generation && keep(boxed.value)) {
        this.kept.set(key, boxed);
      }
      return boxed;
    } finally {
      if (generation === this.generation) {
        this.inFlight.delete(key);
      }
    }
  }
}

/** Ouvre un {@link LruStampedStore} par cache. */
@Injectable()
export class LruStampedStores extends StampedStores {
  open(_name: string, capacity: number): StampedStore {
    return new LruStampedStore(capacity);
  }
}
