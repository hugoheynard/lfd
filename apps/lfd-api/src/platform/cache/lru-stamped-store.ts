import { Injectable } from "@nestjs/common";
import { LRUCache } from "lru-cache";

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

  clear(): Promise<void> {
    this.generation += 1;
    this.kept.clear();
    this.inFlight.clear();
    return Promise.resolve();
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
