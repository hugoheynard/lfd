import { RecordingCacheOutcomes } from "../../metrics/__tests__/metrics-doubles.js";
import { CACHE_SUBJECTS } from "../cache-subjects.js";
import { LruStampedStores } from "../lru-stamped-store.js";
import { StampedCaches } from "../stamped-caches.js";
import { StampFeed } from "../stamp-feed.js";
import { StampSource } from "../stamp-source.js";
import { WriteSignal } from "../write-signal.js";
import { currentRequestContext } from "../../context/request-context.store.js";
import type { RequestContext } from "../../context/request-context.js";

/** `StampSource` en mémoire : les estampilles se posent à la main, les lectures se comptent. */
export class InMemoryStampSource extends StampSource {
  readonly stamps = new Map<string, string>();
  readonly reads: (readonly string[])[] = [];
  /** Le journal partagé des événements, pour vérifier l'ordre des lectures. */
  constructor(private readonly events: string[] = []) {
    super();
  }

  read(subjects: readonly string[]): Promise<ReadonlyMap<string, string>> {
    this.reads.push([...subjects]);
    this.events.push("stamp");
    const found = new Map<string, string>();
    for (const subject of subjects) {
      const value = this.stamps.get(subject);
      if (value !== undefined) {
        found.set(subject, value);
      }
    }
    return Promise.resolve(found);
  }
}

/** `WriteSignal` qu'un test fait monter à la main, par requête. */
export class ManualWriteSignal extends WriteSignal {
  private readonly writes = new WeakMap<RequestContext, number>();

  writesInRequest(): number | null {
    const context = currentRequestContext();
    return context === null ? null : (this.writes.get(context) ?? 0);
  }

  write(): void {
    const context = currentRequestContext();
    if (context !== null) {
      this.writes.set(context, (this.writes.get(context) ?? 0) + 1);
    }
  }
}

/** `StampFeed` posé à la main : `healthy` faux, il ne répond rien (écoute douteuse). */
export class ManualStampFeed extends StampFeed {
  readonly stamps = new Map<string, string>();
  healthy = true;
  forgotten = 0;

  latest(subject: string): string | null {
    return this.healthy ? (this.stamps.get(subject) ?? null) : null;
  }

  forget(): Promise<void> {
    this.forgotten += 1;
    return Promise.resolve();
  }
}

/**
 * Un registre de caches de test sur le vrai registre des sujets, estampilles
 * en mémoire : une suite d'adaptateur fait monter `source.stamps` pour
 * simuler une écriture vue par la base.
 */
export function testStampedCaches(source: InMemoryStampSource): StampedCaches {
  return new StampedCaches(
    CACHE_SUBJECTS,
    source,
    new ManualWriteSignal(),
    new LruStampedStores(),
    new RecordingCacheOutcomes(),
    new ManualStampFeed(),
  );
}
