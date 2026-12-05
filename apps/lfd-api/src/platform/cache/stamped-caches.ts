import { Inject, Injectable } from "@nestjs/common";

import { CacheOutcomeRecorder } from "../metrics/cache-outcome-recorder.js";
import { assertDeclared, StampedCacheMisdeclaredError } from "./cache-errors.js";
import { type CacheSubject } from "./cache-subjects.js";
import { RequestStamps } from "./request-stamps.js";
import { StampedCache, type StampedCacheDeclaration } from "./stamped-cache.js";
import { StampedStores } from "./stamped-store.js";
import { StampSource } from "./stamp-source.js";
import { WriteSignal } from "./write-signal.js";

/**
 * Le jeton du registre des sujets : `CACHE_SUBJECTS` (`cache-subjects.ts`) en production, un
 * registre de test dans les suites.
 */
export const CACHE_SUBJECT_REGISTRY = Symbol("CACHE_SUBJECT_REGISTRY");

/**
 * **Le registre des caches sous estampille** — le seul endroit où l'on en
 * crée.
 *
 * Il refuse un sujet que `CACHE_SUBJECTS` (`cache-subjects.ts`) ne déclare pas, partage la
 * lecture des estampilles d'une requête entre tous ses caches, et porte le
 * seul `forgetAll()` que le harnais e2e appelle : le `TRUNCATE` des tests
 * ramène les compteurs à zéro, et une réponse gardée sous un numéro qui
 * revient serait resservie à la suite suivante.
 */
@Injectable()
export class StampedCaches {
  private readonly caches: { readonly subject: string; forget(): Promise<void> }[] = [];
  private readonly declared: ReadonlySet<string>;
  private readonly stamps: RequestStamps;

  constructor(
    @Inject(CACHE_SUBJECT_REGISTRY) subjects: readonly CacheSubject[],
    source: StampSource,
    signal: WriteSignal,
    private readonly stores: StampedStores,
    private readonly outcomes: CacheOutcomeRecorder,
  ) {
    this.declared = new Set(subjects.map((entry) => entry.subject));
    this.stamps = new RequestStamps(source, signal, () => this.subjectsInUse());
  }

  /** Un cache neuf, sous un sujet déclaré. */
  create<K extends string, V>(declaration: StampedCacheDeclaration<K, V>): StampedCache<K, V> {
    if (!this.declared.has(declaration.subject)) {
      throw new StampedCacheMisdeclaredError(
        `le sujet « ${declaration.subject} » n'est pas inscrit au registre`,
      );
    }
    assertDeclared(declaration);
    const cache = new StampedCache(declaration, {
      stamps: this.stamps,
      store: this.stores.open(declaration.subject, declaration.capacity),
      outcomes: this.outcomes,
    });
    this.caches.push(cache);
    return cache;
  }

  /** Oublie tout ce que tous les caches gardent. Réservé aux tests. */
  async forgetAll(): Promise<void> {
    await Promise.all(this.caches.map((cache) => cache.forget()));
  }

  private subjectsInUse(): readonly string[] {
    return [...new Set(this.caches.map((cache) => cache.subject))];
  }
}
