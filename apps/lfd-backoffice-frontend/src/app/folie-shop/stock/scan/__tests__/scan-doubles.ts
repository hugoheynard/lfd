import { type Observable, defer } from 'rxjs';

import { MemoryScanQueueStore } from '../data/memory-scan-queue.store';
import type { QueuedReading } from '../data/scan-reading';

/** La file durable jouée en mémoire : deux sessions sur la même sont deux onglets, ou un rechargement. */
export class DurableDouble extends MemoryScanQueueStore {
  override readonly durable = true;
}

export function httpError(status: number, message?: string): unknown {
  return { status, error: message === undefined ? null : { message } };
}

type Answer = 'accept' | 'lose_answer' | { readonly refuse: unknown } | Promise<void>;

/**
 * Le serveur vu du poste : il ne compte un `scanId` qu'une fois. `next` dit
 * comment il répond aux prochains envois ; ensuite, il accepte.
 */
export class ServerDouble {
  readonly batches: (readonly string[])[] = [];
  readonly counted: string[] = [];
  readonly next: Answer[] = [];
  inFlight = 0;
  mostInFlight = 0;

  readonly send = (readings: readonly QueuedReading[]): Observable<void> =>
    defer(async () => {
      this.batches.push(readings.map((reading) => reading.code));
      this.inFlight += 1;
      this.mostInFlight = Math.max(this.mostInFlight, this.inFlight);
      try {
        await this.answer(readings, this.next.shift() ?? 'accept');
      } finally {
        this.inFlight -= 1;
      }
    });

  private readonly seen = new Set<string>();

  private async answer(readings: readonly QueuedReading[], answer: Answer): Promise<void> {
    if (answer instanceof Promise) {
      await answer;
    } else if (typeof answer === 'object') {
      throw answer.refuse;
    }
    for (const { scanId, code } of readings) {
      if (!this.seen.has(scanId)) {
        this.seen.add(scanId);
        this.counted.push(code);
      }
    }
    if (answer === 'lose_answer') {
      throw httpError(0);
    }
  }
}

/** Les Web Locks, réduits à ce qu'on en attend : un à la fois par nom, chacun son tour. */
export function locksDouble(): {
  request: (name: string, work: () => Promise<void>) => Promise<void>;
} {
  const tails = new Map<string, Promise<void>>();
  return {
    request: (name, work) => {
      const turn = (tails.get(name) ?? Promise.resolve()).then(work);
      tails.set(
        name,
        turn.catch(() => undefined),
      );
      return turn;
    },
  };
}

/** `BroadcastChannel` sans délai : jsdom et Node n'ont pas le même type d'événement. */
export class ChannelDouble {
  private static readonly open = new Set<ChannelDouble>();
  onmessage: ((event: { readonly data: unknown }) => void) | null = null;

  constructor(private readonly name: string) {
    ChannelDouble.open.add(this);
  }

  postMessage(data: unknown): void {
    for (const other of ChannelDouble.open) {
      if (other !== this && other.name === this.name) {
        other.onmessage?.({ data });
      }
    }
  }

  close(): void {
    ChannelDouble.open.delete(this);
  }
}
