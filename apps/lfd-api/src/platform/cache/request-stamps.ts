import type { RequestContext } from "../context/request-context.js";
import { currentRequestContext } from "../context/request-context.store.js";
import type { StampSource } from "./stamp-source.js";
import type { WriteSignal } from "./write-signal.js";

/** Les estampilles lues pour une requête, et le nombre d'écritures vues à ce moment. */
interface RequestMemo {
  readonly writes: number;
  readonly subjects: ReadonlySet<string>;
  readonly stamps: Promise<ReadonlyMap<string, string>>;
}

/**
 * **Les estampilles d'une requête** — une lecture par requête, pour tous les
 * sujets à la fois (plan
 * `documentation/caching-usage/plan-l-estampille-generique.md`, § 2,
 * règles 3 et 3 bis).
 *
 * - Dans une requête : la première lecture lit **tous** les sujets connus en
 *   une requête SQL et les garde, accrochés au contexte de la requête (une
 *   `WeakMap` : rien ne survit à la requête). Dès que {@link WriteSignal} a
 *   vu une écriture de plus, tout est relu : une requête voit sa propre
 *   écriture.
 * - Hors requête (cron, abonné durable, rappel d'après validation) : relue à
 *   chaque appel, jamais gardée — rien ne dirait quand l'oublier.
 */
export class RequestStamps {
  private readonly memos = new WeakMap<RequestContext, RequestMemo>();

  constructor(
    private readonly source: StampSource,
    private readonly signal: WriteSignal,
    private readonly knownSubjects: () => readonly string[],
  ) {}

  /** L'estampille de `subject`, ou `null` s'il n'a pas de ligne en base. */
  async stampOf(subject: string): Promise<string | null> {
    const context = currentRequestContext();
    const writes = this.signal.writesInRequest();
    if (context === null || writes === null) {
      const stamps = await this.source.read([subject]);
      return stamps.get(subject) ?? null;
    }
    const stamps = await this.memoFor(context, writes, subject).stamps;
    return stamps.get(subject) ?? null;
  }

  private memoFor(context: RequestContext, writes: number, subject: string): RequestMemo {
    const kept = this.memos.get(context);
    if (kept !== undefined && kept.writes === writes && kept.subjects.has(subject)) {
      return kept;
    }
    const subjects = new Set([...this.knownSubjects(), subject]);
    const memo: RequestMemo = {
      writes,
      subjects,
      stamps: this.source.read([...subjects]).catch((cause: unknown) => {
        // Une lecture ratée n'est pas gardée : l'appel suivant retente.
        if (this.memos.get(context) === memo) {
          this.memos.delete(context);
        }
        throw cause;
      }),
    };
    this.memos.set(context, memo);
    return memo;
  }
}
