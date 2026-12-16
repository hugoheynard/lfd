import type { QueuedReading, ScanReading } from './scan-reading';
import { countsOf, ScanQueueStore } from './scan-queue.store';

/**
 * La file **sans garde** : le recours d'un navigateur qui refuse IndexedDB
 * (navigation privée). Elle tient tant que la page reste ouverte, et l'écran
 * le dit.
 */
export class MemoryScanQueueStore extends ScanQueueStore {
  override readonly durable: boolean = false;
  private queue: readonly QueuedReading[] = [];
  private last = 0;

  override add(reading: ScanReading): Promise<void> {
    this.last += 1;
    this.queue = [...this.queue, { ...reading, position: this.last }];
    return Promise.resolve();
  }

  override ofSession(sessionId: string): Promise<readonly QueuedReading[]> {
    return Promise.resolve(this.queue.filter((reading) => reading.sessionId === sessionId));
  }

  override remove(readings: readonly QueuedReading[]): Promise<void> {
    const gone = new Set(readings.map((reading) => reading.position));
    this.queue = this.queue.filter((reading) => !gone.has(reading.position));
    return Promise.resolve();
  }

  override waitingCounts(): Promise<ReadonlyMap<string, number>> {
    return Promise.resolve(countsOf(this.queue.map((reading) => reading.sessionId)));
  }
}
