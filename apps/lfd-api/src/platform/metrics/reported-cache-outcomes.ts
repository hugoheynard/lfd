import { Injectable } from "@nestjs/common";

import { CacheLookupReporter } from "../observability/cache-lookup-reporter.js";
import { CacheOutcomeRecorder } from "./cache-outcome-recorder.js";
import { InMemoryCacheOutcomes } from "./in-memory-cache-outcomes.js";

/** Les issues qui disent « le cache a servi ». */
const HITS: ReadonlySet<string> = new Set(["hit", "memory"]);

/** Les issues qui disent « le cache n'a pas servi, il a fallu lire ». */
const MISSES: ReadonlySet<string> = new Set([
  "miss",
  "stale",
  "stamp_moved",
  "load",
  "in-transaction",
  "unstamped",
  "fallback",
  "unreadable",
]);

/**
 * Une issue lue comme un passage au cache : `true` servi, `false` non servi,
 * `null` si ce n'est pas un passage (la vie de l'écoute : `connected`,
 * `heartbeat`…). Une issue inconnue n'est pas comptée : mieux vaut un passage
 * de moins qu'un taux faussé.
 */
export function lookupOf(outcome: string): boolean | null {
  if (HITS.has(outcome)) {
    return true;
  }
  return MISSES.has(outcome) ? false : null;
}

/**
 * **Les issues de cache, comptées ET signalées.** Elles restent comptées en
 * mémoire pour l'onglet Cache de la Santé, et chaque passage part aussi chez
 * Sentry (`CacheLookupReporter`), pour son écran « Caches ». Un seul point de
 * branchement : tout cache qui compte ses issues est couvert.
 */
@Injectable()
export class ReportedCacheOutcomes extends CacheOutcomeRecorder {
  constructor(
    private readonly memory: InMemoryCacheOutcomes,
    private readonly reporter: CacheLookupReporter,
  ) {
    super();
  }

  record(cache: string, outcome: string): void {
    this.memory.record(cache, outcome);
    const hit = lookupOf(outcome);
    if (hit === null) {
      return;
    }
    try {
      this.reporter.report(cache, hit);
    } catch {
      // Une sonde ne fait pas échouer ce qu'elle mesure.
    }
  }
}
