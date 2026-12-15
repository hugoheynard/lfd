import type { QueuedReading, ScanReading } from './scan-reading';

/**
 * **La file des lectures pas encore envoyées** (`plan-stock.md`, § 6). Elle
 * garde et rend, dans l'ordre ; elle n'envoie rien et ne compte rien.
 */
export abstract class ScanQueueStore {
  /** Survit-elle à un rechargement de la page ? */
  abstract readonly durable: boolean;

  /** Se résout quand la lecture est écrite : avant cela, elle n'est pas comptée. */
  abstract add(reading: ScanReading): Promise<void>;

  /** Les lectures d'une session, dans l'ordre où elles ont été faites. */
  abstract ofSession(sessionId: string): Promise<readonly QueuedReading[]>;

  abstract remove(readings: readonly QueuedReading[]): Promise<void>;

  /** Combien de lectures attendent, par session ; une session à jour n'y est pas. */
  abstract waitingCounts(): Promise<ReadonlyMap<string, number>>;
}

/** Le compte par session d'une suite d'identifiants de session. */
export function countsOf(sessionIds: readonly string[]): ReadonlyMap<string, number> {
  const counts = new Map<string, number>();
  for (const sessionId of sessionIds) {
    counts.set(sessionId, (counts.get(sessionId) ?? 0) + 1);
  }
  return counts;
}
