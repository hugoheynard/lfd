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
