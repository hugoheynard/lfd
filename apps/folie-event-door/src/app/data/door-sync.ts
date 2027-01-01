import { DOCUMENT } from '@angular/common';
import { ErrorHandler, inject, Injectable, signal } from '@angular/core';

import { DoorApi, DoorFailure } from './door-api';
import { DoorDesk, sentOf } from './door-desk';
import type { KeptAccess } from './kept';

/** Un envoi : assez petit pour passer vite sur un mauvais réseau. */
export const BATCH_MAX = 100;
/** Entre deux envois, quand des passages attendent. */
export const SEND_EVERY_MS = 5_000;
/** Entre deux lectures, quand rien n'attend. */
export const READ_EVERY_MS = 30_000;
export const TABLES_EVERY_MS = 5 * 60_000;
const RETRIES_MS = [5_000, 10_000, 20_000, 60_000] as const;
/** Ce qu'un verdict attend du réseau avant de se rendre sur ce qu'on sait. */
const REFRESH_WITHIN_MS = 3_000;

/**
 * **Le moteur d'échange** (`plan-scan.md`, § 4) : un appel à la fois. Il dépose
 * les passages, lit ce qui a changé, et recommence ; une panne ne perd rien.
 */
@Injectable({ providedIn: 'root' })
export class DoorSync {
  private readonly api = inject(DoorApi);
  private readonly desk = inject(DoorDesk);
  private readonly errors = inject(ErrorHandler);
  private readonly document = inject(DOCUMENT);

  /** Le dernier échange a-t-il abouti ? `null` : pas encore essayé. */
  readonly online = signal<boolean | null>(null);
  /** Le serveur refuse l'envoi lui-même, pas un passage : une version trop ancienne, par exemple. */
  readonly rejected = signal(false);

  private timer: ReturnType<typeof setTimeout> | null = null;
  private turn: Promise<unknown> = Promise.resolve();
  private running = false;
  private batch = BATCH_MAX;
  private failures = 0;
  private retryAfter: number | null = null;
  private lastExchange = Number.NEGATIVE_INFINITY;
  private lastTables = Number.NEGATIVE_INFINITY;

  start(): void {
    this.document.addEventListener('visibilitychange', () => this.plan());
    globalThis.addEventListener?.('online', () => this.soon());
    this.soon();
  }

  /** Un passage vient d'être fait : il part, au plus un envoi toutes les cinq secondes. */
  plan(): void {
    this.arm(Math.max(0, this.pause() - (performance.now() - this.lastExchange)));
  }

  /** Sans attendre le prochain tour : le réseau revient, ou quelqu'un le demande. */
  soon(): void {
    this.failures = 0;
    this.arm(0);
  }

  /** Tout envoyer maintenant ; `false` : il en reste. */
  async flush(): Promise<boolean> {
    // Plus rien ne s'annule : on rend le téléphone, ou on veut tout voir parti.
    this.desk.release();
    await this.inTurn(() => this.empty());
    this.plan();
    return this.desk.waiting().length === 0;
  }

  /**
   * Rafraîchit la liste avant un verdict, ou sur un geste ; `false` : pas fait
   * dans le temps donné (`null` : sans limite). L'échange, lui, continue.
   */
  async refresh(
    what: 'changes' | 'full',
    within: number | null = REFRESH_WITHIN_MS,
  ): Promise<boolean> {
    let late: ReturnType<typeof setTimeout> | undefined;
    const done = this.inTurn(() => (what === 'full' ? this.reload() : this.exchange()));
    if (within === null) {
      return done;
    }
    const result = await Promise.race([
      done,
      new Promise<false>((resolve) => {
        late = setTimeout(() => resolve(false), within);
      }),
    ]);
    clearTimeout(late);
    return result;
  }

  /** Relit les tables ; un échec garde celles qu'on a. */
  async readTables(token: string): Promise<void> {
    try {
      const tables = await this.api.tables(token);
      this.lastTables = performance.now();
      await this.desk.seat(tables);
    } catch {
      // La table est un confort : la porte fonctionne sans elle.
    }
  }

  private arm(delay: number): void {
    if (this.timer !== null) {
      clearTimeout(this.timer);
    }
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.tick();
    }, delay);
  }

  private async tick(): Promise<void> {
    if (this.running) {
      return;
    }
    this.running = true;
    try {
      await this.inTurn(() => this.exchange());
    } catch (error) {
      this.errors.handleError(error);
    } finally {
      // Même après une erreur imprévue : une boucle arrêtée garderait les passages pour elle.
      this.running = false;
      if (this.wanted()) {
        this.plan();
      }
    }
  }

  /** Y a-t-il encore de quoi appeler ? Une page cachée n'envoie que ce qui attend. */
  private wanted(): boolean {
    const access = this.desk.access();
    return (
      access !== null &&
      access.state !== 'cut' &&
      (this.desk.sendable().length > 0 || access.state === 'over' || !this.document.hidden)
    );
  }

  private pause(): number {
    if (this.failures > 0) {
      return this.retryAfter ?? RETRIES_MS[Math.min(this.failures, RETRIES_MS.length) - 1] ?? 0;
    }
    return this.desk.sendable().length > 0 ? SEND_EVERY_MS : READ_EVERY_MS;
  }

  /** Un appel attend la fin du précédent. */
  private inTurn<T>(work: () => Promise<T>): Promise<T> {
    const next = this.turn.then(work);
    this.turn = next.catch(() => undefined);
    return next;
  }

  /** Un échange ; `true` : le serveur a répondu et l'état est à jour. */
  private async exchange(): Promise<boolean> {
    const access = this.desk.access();
    if (access === null || access.state === 'cut' || !this.wanted()) {
      return false;
    }
    this.lastExchange = performance.now();
    try {
      if (this.desk.sendable().length > 0) {
        await this.deposit(access);
      } else if (access.state === 'over') {
        if (this.desk.waiting().length === 0 && this.desk.setAside().length === 0) {
          await this.desk.forget('all_received');
        }
        return true;
      } else if (this.desk.session() === null) {
        // L'accès s'est ouvert, puis le réseau est tombé : la liste reste à charger.
        return await this.reload();
      } else {
        await this.readChanges(access);
      }
      this.succeeded();
      return true;
    } catch (error) {
      await this.failed(error, access.accessId);
      return false;
    }
  }

  private async deposit(access: KeptAccess): Promise<void> {
    const sending = this.desk.sendable().slice(0, this.batch);
    try {
      const { results, changes } = await this.api.deposit(access.token, {
        since: access.cursor,
        passages: sending.map(sentOf),
      });
      await this.desk.receive(access.accessId, changes, results);
      if (!changes.complete) {
        await this.readChanges(access);
      }
      this.batch = Math.min(BATCH_MAX, this.batch * 2);
    } catch (error) {
      if (!(error instanceof DoorFailure) || error.kind !== 'invalid') {
        throw error;
      }
      await this.isolate(access, sending[0]?.clientId ?? '', sending.length);
    }
  }

  /**
   * Un envoi refusé en bloc : la faute est-elle dans un passage ? Le même envoi
   * **vide** le dit. Sinon rien n'est mis de côté.
   */
  private async isolate(access: KeptAccess, first: string, size: number): Promise<void> {
    const { changes } = await this.api.deposit(access.token, {
      since: access.cursor,
      passages: [],
    });
    await this.desk.receive(access.accessId, changes);
    if (size === 1) {
      await this.desk.putAside(new Set([first]), true);
      this.batch = BATCH_MAX;
    } else {
      this.batch = Math.ceil(size / 2);
    }
    this.lastExchange = Number.NEGATIVE_INFINITY;
  }

  /** Lit jusqu'au bout : une page pleine en annonce une autre. */
  private async readChanges({ accessId, token, cursor }: KeptAccess): Promise<void> {
    let since = this.desk.access()?.cursor ?? cursor;
    let complete = false;
    let newcomers = false;
    while (!complete) {
      const changes = await this.api.changes(token, since);
      const known = this.desk.tickets();
      newcomers ||= changes.tickets.some(({ id }) => !known.has(id));
      await this.desk.receive(accessId, changes);
      complete = changes.complete || changes.cursor === since;
      since = changes.cursor;
    }
    if (newcomers || performance.now() - this.lastTables > TABLES_EVERY_MS) {
      await this.readTables(token);
    }
  }

  private async empty(): Promise<boolean> {
    let before = '';
    while (this.desk.sendable().length > 0) {
      // Un tour qui ne règle rien et ne coupe rien ne réglera rien de plus.
      const now = `${String(this.desk.sendable().length)}/${String(this.batch)}`;
      if (now === before || !(await this.exchange())) {
        return false;
      }
      before = now;
    }
    return true;
  }

  private async reload(): Promise<boolean> {
    const access = this.desk.access();
    if (access?.state !== 'open' || !(await this.empty())) {
      return false;
    }
    try {
      await this.desk.reload(access.accessId, await this.api.session(access.token));
      this.succeeded();
      return true;
    } catch (error) {
      await this.failed(error, access.accessId);
      return false;
    }
  }

  private succeeded(): void {
    this.failures = 0;
    this.retryAfter = null;
    this.rejected.set(false);
    this.online.set(true);
  }

  private async failed(error: unknown, accessId: string): Promise<void> {
    this.failures += 1;
    if (!(error instanceof DoorFailure)) {
      throw error;
    }
    this.retryAfter = error.retryAfterMs;
    this.online.set(error.kind !== 'unreachable');
    this.rejected.set(error.kind === 'invalid');
    switch (error.kind) {
      case 'refused':
        await this.desk.leave(accessId, 'cut');
        break;
      case 'over':
        await this.desk.leave(accessId, 'over');
        break;
      case 'unreachable':
        // Un lot trop lourd échoue comme une panne : le suivant est plus petit.
        this.batch = Math.max(1, Math.floor(this.batch / 2));
        break;
      default:
        break;
    }
  }
}
