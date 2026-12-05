import { Inject, Injectable } from "@nestjs/common";

import { CacheOutcomeRecorder } from "../metrics/cache-outcome-recorder.js";
import { assertDeclared, StampedCacheMisdeclaredError } from "./cache-errors.js";
import { type CacheRegime, type CacheSubject } from "./cache-subjects.js";
import { RequestStamps } from "./request-stamps.js";
import { StampedCache, type StampedCacheDeclaration } from "./stamped-cache.js";
import { StampedStores } from "./stamped-store.js";
import { StampFeed } from "./stamp-feed.js";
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
 * revient serait resservie à la suite suivante — l'écoute oublie donc aussi
 * ses estampilles reçues, qui ne savent que monter.
 */
@Injectable()
export class StampedCaches {
  private readonly caches: { readonly subject: string; forget(): Promise<void> }[] = [];
  private readonly declared: ReadonlyMap<string, CacheRegime>;
  private readonly stamps: RequestStamps;

  constructor(
    @Inject(CACHE_SUBJECT_REGISTRY) subjects: readonly CacheSubject[],
    source: StampSource,
    signal: WriteSignal,
    private readonly stores: StampedStores,
    private readonly outcomes: CacheOutcomeRecorder,
    private readonly feed: StampFeed,
  ) {
    this.declared = new Map(
      subjects.map((entry) => [entry.subject, entry.regime ?? "per-request"] as const),
    );
    this.stamps = new RequestStamps(
      source,
      signal,
      () => this.subjectsInUse(),
      feed,
      (subject) => this.declared.get(subject) ?? "per-request",
    );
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
    this.stamps.forget();
    await this.feed.forget();
    await Promise.all(this.caches.map((cache) => cache.forget()));
  }

  private subjectsInUse(): readonly string[] {
    return [...new Set(this.caches.map((cache) => cache.subject))];
  }
}
