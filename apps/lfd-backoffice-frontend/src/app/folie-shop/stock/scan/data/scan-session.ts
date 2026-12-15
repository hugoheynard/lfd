import { computed, type Signal, signal } from '@angular/core';
import { firstValueFrom, type Observable, timeout } from 'rxjs';

import {
  leftReadingsLabel,
  type QueuedReading,
  readingsByPerson,
  readingsLabel,
  SCAN_BATCH_MAX,
  SCAN_CODE_MAX_LENGTH,
} from './scan-reading';
import type { ScanQueueStore } from './scan-queue.store';
import { type SendFailure, sendFailureOf } from './send-failure';
import { TabLink, type TabNews } from './tab-link';

/** Le temps laissé à un envoi ; au-delà, il est tenu pour perdu et repart. */
const SEND_TIMEOUT_MS = 30_000;
const FIRST_RETRY_MS = 2_000;
const LAST_RETRY_MS = 60_000;

/** Ce qu'un écran de comptage donne à sa session. */
export interface ScanSessionOptions {
  /** Unique entre tous les comptages : « receipt:rcp_1 ». */
  readonly sessionId: string;
  readonly user: { readonly id: string; readonly name: string };
  /** Un lot, dans l'ordre. Un `Observable` : un envoi trop long s'annule vraiment. */
  readonly send: (readings: readonly QueuedReading[]) => Observable<unknown>;
  /** Des lectures sont au serveur : celles de ce poste, ou aucune si un autre onglet les a envoyées. */
  readonly sent: (readings: readonly QueuedReading[]) => void;
}

export type RecordOutcome = 'kept' | 'too_long' | 'not_kept';

export type SendState =
  | { readonly kind: 'idle' }
  | { readonly kind: 'sending' }
  | SendFailure
  /** La file elle-même ne se lit plus. */
  | { readonly kind: 'unreadable'; readonly message: string };

/**
 * **Une session de comptage au poste** (`plan-stock.md`, § 6) : chaque lecture
 * s'écrit dans la file avant d'être montrée, part par lots dans l'ordre, et
 * n'en sort qu'une fois le lot accepté. Une réponse perdue renvoie les mêmes
 * identifiants : le serveur ne les compte qu'une fois.
 *
 * Elle n'envoie que les lectures de **la personne connectée** : le serveur
 * note qui compte d'après le compte qui envoie, et un inventaire s'approuve
 * par quelqu'un d'autre.
 *
 * À ouvrir par `ScanSessions`, et à fermer avec l'écran. La fermer ne perd
 * rien : la file reste, la prochaine ouverture l'envoie.
 */
export class ScanSession {
  private readonly queue = signal<readonly QueuedReading[]>([]);
  private readonly loaded = signal(false);
  private readonly sendState = signal<SendState>({ kind: 'idle' });
  private readonly tabs: TabLink;
  private running = false;
  private again = false;
  private attempts = 0;
  private reading = 0;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private closed = false;

  /** Les lectures de la personne connectée, pas encore acceptées par le serveur, dans l'ordre. */
  readonly waiting: Signal<readonly QueuedReading[]> = computed(() =>
    this.queue().filter((reading) => this.isMine(reading)),
  );
  /**
   * Celles d'une autre personne, restées sur ce poste. Elles ne partent jamais
   * d'ici : le serveur les croirait lues par la personne connectée.
   */
  readonly others: Signal<readonly QueuedReading[]> = computed(() =>
    this.queue().filter((reading) => !this.isMine(reading)),
  );
  readonly state: Signal<SendState> = this.sendState.asReadonly();
  readonly durable: boolean;

  /** Pourquoi un geste final (valider, clore) doit attendre ; `null` : rien n'attend. */
  readonly holdsBack = computed<string | null>(() => {
    if (this.sendState().kind === 'unreadable') {
      return 'Les lectures gardées sur ce poste ne se relisent pas : rechargez la page.';
    }
    if (!this.loaded()) {
      return 'Les lectures gardées sur ce poste se relisent.';
    }
    const count = this.waiting().length;
    if (count > 0) {
      return `${readingsLabel(count)} de ce poste ${count > 1 ? 'attendent' : 'attend'} encore d’être ${count > 1 ? 'envoyées' : 'envoyée'}.`;
    }
    const left = readingsByPerson(this.others());
    return left.length === 0 ? null : left.map(leftReadingsLabel).join(' ');
  });

  constructor(
    private readonly store: ScanQueueStore,
    private readonly options: ScanSessionOptions,
  ) {
    this.durable = store.durable;
    this.tabs = new TabLink(options.sessionId, (news) => void this.hear(news));
    window.addEventListener('online', this.onOnline);
    document.addEventListener('visibilitychange', this.onVisible);
    window.addEventListener('beforeunload', this.onLeaving);
  }

  /** Relit ce qui attendait d'une visite précédente, et l'envoie. */
  async start(): Promise<void> {
    await this.reread();
    await this.flush();
  }

  /** Garde une lecture, puis l'envoie. Se résout dès qu'elle est gardée. */
  async record(code: string, context: Readonly<Record<string, string>>): Promise<RecordOutcome> {
    if (code.length > SCAN_CODE_MAX_LENGTH) {
      return 'too_long';
    }
    const { sessionId, user } = this.options;
    try {
      await this.store.add({
        scanId: crypto.randomUUID(),
        sessionId,
        userId: user.id,
        userName: user.name,
        code,
        readAt: new Date().toISOString(),
        context,
      });
    } catch {
      return 'not_kept';
    }
    await this.reread();
    this.tabs.tell('added');
    if (this.mayInsist()) {
      void this.flush();
    }
    return 'kept';
  }

  /** Réessaie maintenant, sur demande : même après un refus. */
  async retry(): Promise<void> {
    await this.flush();
  }

  /** Retire des lectures que le serveur refuse : un geste voulu, jamais automatique. */
  async discard(readings: readonly QueuedReading[]): Promise<void> {
    await this.tabs.alone(() => this.store.remove(readings));
    this.tabs.tell('removed');
    await this.reread();
    await this.flush();
  }

  close(): void {
    this.closed = true;
    this.cancelRetry();
    this.tabs.close();
    window.removeEventListener('online', this.onOnline);
    document.removeEventListener('visibilitychange', this.onVisible);
    window.removeEventListener('beforeunload', this.onLeaving);
  }

  private readonly onOnline = (): void => {
    if (this.sendState().kind !== 'refused') {
      void this.flush();
    }
  };

  private readonly onVisible = (): void => {
    const { kind } = this.sendState();
    if (document.visibilityState === 'visible' && (kind === 'retry' || kind === 'signed_out')) {
      void this.flush();
    }
  };

  /** Sans garde durable, quitter la page perdrait ce qui attend : le navigateur prévient. */
  private readonly onLeaving = (event: BeforeUnloadEvent): void => {
    if (!this.durable && this.queue().length > 0) {
      event.preventDefault();
    }
  };

  /** Une lecture neuve ne presse pas un envoi déjà en échec : le délai, ou la personne, décide. */
  private mayInsist(): boolean {
    const { kind } = this.sendState();
    return kind === 'idle' || kind === 'sending';
  }

  /** Un envoi à la fois : demandé pendant un envoi, il suit. */
  private async flush(): Promise<void> {
    this.cancelRetry();
    if (this.running) {
      this.again = true;
      return;
    }
    this.running = true;
    try {
      do {
        this.again = false;
        await this.tabs.alone(() => this.sendAll());
      } while (this.again && !this.closed);
    } catch {
      this.sayUnreadable();
    } finally {
      this.running = false;
    }
  }

  /** La file se relit sous le verrou : l'autre onglet a pu l'envoyer entre-temps. */
  private async sendAll(): Promise<void> {
    while (!this.closed) {
      const waiting = (await this.readQueue()).filter((reading) => this.isMine(reading));
      if (waiting.length === 0) {
        this.sendState.set({ kind: 'idle' });
        return;
      }
      const batch = waiting.slice(0, SCAN_BATCH_MAX);
      this.sendState.set({ kind: 'sending' });
      try {
        await firstValueFrom(this.options.send(batch).pipe(timeout(SEND_TIMEOUT_MS)));
      } catch (error) {
        this.failed(sendFailureOf(error));
        return;
      }
      this.attempts = 0;
      await this.store.remove(batch);
      await this.readQueue();
      this.tabs.tell('sent');
      this.options.sent(batch);
    }
  }

  private failed(failure: SendFailure): void {
    // Ce qui s'est ajouté pendant l'envoi n'a rien à tenter de plus tout de suite.
    this.again = false;
    this.sendState.set(failure);
    if (failure.kind === 'retry' && !this.closed) {
      const delay = Math.min(FIRST_RETRY_MS * 2 ** this.attempts, LAST_RETRY_MS);
      this.attempts += 1;
      this.retryTimer = setTimeout(() => void this.flush(), delay);
    }
  }

  private async hear(news: TabNews): Promise<void> {
    await this.reread();
    if (news === 'sent') {
      this.options.sent([]);
    }
    if (this.waiting().length === 0 && !this.running) {
      this.cancelRetry();
      this.sendState.set({ kind: 'idle' });
    } else if (news === 'added' && this.mayInsist()) {
      // L'autre onglet peut se fermer avant d'avoir envoyé : celui-ci prend son tour.
      void this.flush();
    }
  }

  private async reread(): Promise<void> {
    try {
      await this.readQueue();
    } catch {
      this.sayUnreadable();
    }
  }

  /** Seule la dernière relecture demandée se montre : une plus ancienne remettrait ce qui est parti. */
  private async readQueue(): Promise<readonly QueuedReading[]> {
    this.reading += 1;
    const reading = this.reading;
    const waiting = await this.store.ofSession(this.options.sessionId);
    if (reading === this.reading) {
      this.queue.set(waiting);
      this.loaded.set(true);
    }
    return waiting;
  }

  private isMine({ userId }: QueuedReading): boolean {
    return userId === this.options.user.id;
  }

  private sayUnreadable(): void {
    this.sendState.set({
      kind: 'unreadable',
      message: 'Ce navigateur ne relit plus les lectures gardées. Rechargez la page.',
    });
  }

  private cancelRetry(): void {
    if (this.retryTimer !== null) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
  }
}
