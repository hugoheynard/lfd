import { Injectable } from '@angular/core';

import { IndexedDbScanQueueStore } from './indexed-db-scan-queue.store';
import { MemoryScanQueueStore } from './memory-scan-queue.store';
import type { ScanQueueStore } from './scan-queue.store';
import { ScanSession, type ScanSessionOptions } from './scan-session';

/**
 * **L'entrée du scan** pour tout écran de comptage (`plan-stock.md`, § 6) :
 * ouvre une session sur la file de ce poste, et dit ce qui attend ailleurs.
 *
 * La file est unique pour l'application : sans IndexedDB, quitter l'écran
 * sans recharger la page ne perd donc rien.
 */
@Injectable({ providedIn: 'root' })
export class ScanSessions {
  private store: Promise<ScanQueueStore> | null = null;

  async open(options: ScanSessionOptions): Promise<ScanSession> {
    const session = new ScanSession(await this.queue(), options);
    void session.start();
    return session;
  }

  /** Combien de lectures de ce poste attendent, par session de comptage. */
  async waitingCounts(): Promise<ReadonlyMap<string, number>> {
    const store = await this.queue();
    return store.waitingCounts();
  }

  private queue(): Promise<ScanQueueStore> {
    this.store ??= openQueue();
    return this.store;
  }
}

async function openQueue(): Promise<ScanQueueStore> {
  try {
    const store = await IndexedDbScanQueueStore.open();
    // Demandé, jamais exigé : le navigateur évite alors d'effacer la file s'il manque de place.
    void navigator.storage?.persist?.().catch(() => false);
    return store;
  } catch {
    return new MemoryScanQueueStore();
  }
}
