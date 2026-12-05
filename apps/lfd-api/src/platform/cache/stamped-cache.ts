import { isInsideTransaction } from "../database/transaction.store.js";
import type { CacheOutcomeRecorder } from "../metrics/cache-outcome-recorder.js";
import { assertDeclared } from "./cache-errors.js";
import type { RequestStamps } from "./request-stamps.js";
import type { StampedStore } from "./stamped-store.js";

/**
 * À qui une réponse gardée peut être servie. Elle entre dans la clé : deux
 * caches d'un même sujet mais d'audiences différentes ne se partagent rien.
 *
 * - `staff` : au personnel seulement ;
 * - `staff-and-owner` : au personnel et à la société que la réponse décrit ;
 * - `public` : à tout appelant, visiteur compris.
 */
export type CacheAudience = "staff" | "staff-and-owner" | "public";

/** La déclaration d'un cache sous estampille. */
export interface StampedCacheDeclaration<K extends string, V> {
  /** Le sujet de `cache_stamps` : les tables qui rendent la réponse fausse. */
  readonly subject: string;
  readonly audience: CacheAudience;
  /** Le nombre de réponses gardées au plus (les plus anciennes sortent). */
  readonly capacity: number;
  /** La vraie lecture, en base. */
  readonly load: (key: K) => Promise<V>;
  /**
   * Les réponses qui se gardent ; absent = toutes. Une réponse refusée est
   * rendue puis oubliée : l'appel suivant relit (un `sub` encore inconnu,
   * dont la première entrée va écrire).
   */
  readonly keep?: (value: V) => boolean;
}

/** Ce que la brique emploie, fourni par le registre. */
export interface StampedCacheDependencies {
  readonly stamps: RequestStamps;
  readonly store: StampedStore;
  readonly outcomes: CacheOutcomeRecorder;
}

/**
 * **Une réponse gardée sous l'estampille de son sujet** (plan
 * `documentation/caching-usage/plan-l-estampille-generique.md`, § 2 et § 4).
 *
 * Les règles qu'on ne réécrit plus à chaque cache :
 *
 * - l'estampille est lue AVANT le chargement, et la réponse rangée sous
 *   l'estampille lue avant : dans l'autre ordre, une donnée d'avant une
 *   écriture se rangerait sous le numéro d'après ;
 * - dans une transaction, rien de la mémoire : l'estampille se lit hors
 *   transaction, et une réponse lue dans une transaction peut porter ce
 *   qu'elle n'a pas encore validé ;
 * - un sujet sans ligne en base ne garde rien : on ne sait pas ce qui
 *   l'invaliderait.
 *
 * Les issues (`hit`, `miss`, `stale`, `in-transaction`, `unstamped`) vont à
 * {@link CacheOutcomeRecorder}, pour l'onglet Cache de la Santé.
 */
export class StampedCache<K extends string, V> {
  readonly subject: string;
  readonly audience: CacheAudience;
  private readonly label: string;
  private lastLoadedStamp: string | null = null;

  constructor(
    private readonly declaration: StampedCacheDeclaration<K, V>,
    private readonly dependencies: StampedCacheDependencies,
  ) {
    assertDeclared(declaration);
    this.subject = declaration.subject;
    this.audience = declaration.audience;
    this.label = `${declaration.subject}/${declaration.audience}`;
  }

  /** La réponse pour `key` : gardée si l'estampille n'a pas bougé, chargée sinon. */
  async get(key: K): Promise<V> {
    if (isInsideTransaction()) {
      this.record("in-transaction");
      return this.declaration.load(key);
    }
    const stamp = await this.dependencies.stamps.stampOf(this.subject);
    if (stamp === null) {
      this.record("unstamped");
      return this.declaration.load(key);
    }
    const { value, loaded } = await this.dependencies.store.getOrLoad(
      JSON.stringify([this.subject, this.audience, stamp, key]),
      () => this.declaration.load(key),
      this.declaration.keep,
    );
    this.record(loaded ? this.loadOutcome(stamp) : "hit");
    return value;
  }

  /** Oublie tout ce que ce cache garde (remise à zéro des tests). */
  forget(): Promise<void> {
    this.lastLoadedStamp = null;
    return this.dependencies.store.clear();
  }

  /** `stale` quand le chargement suit une estampille qui a bougé, `miss` sinon. */
  private loadOutcome(stamp: string): string {
    const previous = this.lastLoadedStamp;
    this.lastLoadedStamp = stamp;
    return previous !== null && previous !== stamp ? "stale" : "miss";
  }

  private record(outcome: string): void {
    this.dependencies.outcomes.record(this.label, outcome);
  }
}
