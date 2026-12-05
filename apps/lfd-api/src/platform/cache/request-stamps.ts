import type { RequestContext } from "../context/request-context.js";
import { currentRequestContext } from "../context/request-context.store.js";
import type { CacheRegime } from "./cache-subjects.js";
import type { StampFeed } from "./stamp-feed.js";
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
 * - Un sujet `pushed` prend l'estampille de l'écoute ({@link StampFeed}) tant
 *   qu'elle est saine, sans rien lire (plan
 *   `documentation/caching-usage/plan-l-ecoute-et-les-droits-du-staff.md`,
 *   § 2.3). Après une écriture dans la requête, sa première lecture relit
 *   l'estampille en base : si l'écoute la connaît déjà, rien ne reste ;
 *   sinon l'instance retient un **minimum exigé** pour ce sujet, et toute
 *   requête relit en base tant que l'écoute ne l'a pas atteint. Une requête
 *   suivante voit donc sa propre écriture, même avant la notification ; une
 *   écriture étrangère au sujet ne laisse aucune marque.
 */
export class RequestStamps {
  private readonly memos = new WeakMap<RequestContext, RequestMemo>();
  /** Par sujet poussé, l'estampille que l'écoute doit atteindre avant d'être crue seule. */
  private readonly required = new Map<string, bigint>();

  constructor(
    private readonly source: StampSource,
    private readonly signal: WriteSignal,
    private readonly knownSubjects: () => readonly string[],
    private readonly feed: StampFeed,
    private readonly regimeOf: (subject: string) => CacheRegime,
  ) {}

  /** L'estampille de `subject`, ou `null` s'il n'a pas de ligne en base. */
  async stampOf(subject: string): Promise<string | null> {
    const context = currentRequestContext();
    const writes = this.signal.writesInRequest();
    if (context === null || writes === null) {
      const stamps = await this.source.read([subject]);
      return stamps.get(subject) ?? null;
    }
    if (this.regimeOf(subject) === "pushed" && this.feed.latest(subject) !== null) {
      return this.pushedStamp(context, writes, subject);
    }
    return this.readInRequest(context, writes, subject);
  }

  /** Oublie les minimums exigés. Réservé à la remise à zéro des tests. */
  forget(): void {
    this.required.clear();
  }

  private async pushedStamp(
    context: RequestContext,
    writes: number,
    subject: string,
  ): Promise<string | null> {
    const known = this.knownByFeed(subject);
    if (known !== null && writes === 0 && !this.required.has(subject)) {
      return known.toString();
    }
    const read = await this.readInRequest(context, writes, subject);
    if (read === null) {
      return null;
    }
    const value = BigInt(read);
    const after = this.knownByFeed(subject);
    if (after !== null && after >= value) {
      return after.toString();
    }
    const previous = this.required.get(subject);
    this.required.set(subject, previous !== undefined && previous > value ? previous : value);
    return read;
  }

  /** L'estampille de l'écoute ; un minimum atteint tombe ici. `null` = écoute douteuse. */
  private knownByFeed(subject: string): bigint | null {
    const latest = this.feed.latest(subject);
    if (latest === null) {
      return null;
    }
    const known = BigInt(latest);
    const required = this.required.get(subject);
    if (required !== undefined && known >= required) {
      this.required.delete(subject);
    }
    return known;
  }

  private async readInRequest(
    context: RequestContext,
    writes: number,
    subject: string,
  ): Promise<string | null> {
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
