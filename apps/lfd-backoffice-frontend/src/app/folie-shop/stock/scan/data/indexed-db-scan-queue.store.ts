import { type DBSchema, type IDBPDatabase, openDB } from 'idb';

import { isQueuedReading, type QueuedReading, type ScanReading } from './scan-reading';
import { countsOf, ScanQueueStore } from './scan-queue.store';

const DATABASE = 'lfd-folie-shop-scans';
const VERSION = 1;

/**
 * La base du poste. La `value` est ce qu'on y écrit : la base y ajoute
 * `position`, et `isQueuedReading` vérifie ce qu'elle rend.
 */
interface ScanDatabase extends DBSchema {
  readings: {
    key: number;
    value: ScanReading & { readonly position?: number };
    indexes: { sessionId: string; scanId: string };
  };
}

/**
 * **La file dans IndexedDB** : elle survit à un rechargement, à un onglet
 * fermé et à un poste éteint. `position` est tirée par la base, donc l'ordre
 * des lectures tient même avec deux onglets.
 *
 * Une écriture ne se résout qu'à la fin de sa transaction, demandée `strict`
 * (écrite sur le disque, pas seulement en mémoire).
 */
export class IndexedDbScanQueueStore extends ScanQueueStore {
  override readonly durable = true;

  private constructor(private database: IDBPDatabase<ScanDatabase>) {
    super();
  }

  /** @throws si ce navigateur n'offre pas IndexedDB à la page. */
  static async open(): Promise<IndexedDbScanQueueStore> {
    return new IndexedDbScanQueueStore(await openDatabase());
  }

  override async add(reading: ScanReading): Promise<void> {
    await this.attempt(async (database) => {
      const transaction = database.transaction('readings', 'readwrite', { durability: 'strict' });
      await Promise.all([transaction.store.add(reading), transaction.done]);
    });
  }

  override async ofSession(sessionId: string): Promise<readonly QueuedReading[]> {
    const found: readonly unknown[] = await this.attempt((database) =>
      database.getAllFromIndex('readings', 'sessionId', sessionId),
    );
    const readings = found.filter(isQueuedReading);
    if (readings.length < found.length) {
      throw new TypeError('Une lecture gardée sur ce poste est illisible.');
    }
    return readings.sort((a, b) => a.position - b.position);
  }

  override async remove(readings: readonly QueuedReading[]): Promise<void> {
    await this.attempt(async (database) => {
      const transaction = database.transaction('readings', 'readwrite', { durability: 'strict' });
      await Promise.all([
        ...readings.map(({ position }) => transaction.store.delete(position)),
        transaction.done,
      ]);
    });
  }

  override async waitingCounts(): Promise<ReadonlyMap<string, number>> {
    const all = await this.attempt((database) => database.getAll('readings'));
    return countsOf(all.map((reading) => reading.sessionId));
  }

  /**
   * Safari ferme la base d'une page restée en arrière-plan, parfois sans le
   * dire : un geste refusé sur une base fermée la rouvre et repart, une fois.
   * Les autres refus (plus de place, par exemple) remontent.
   */
  private async attempt<T>(
    gesture: (database: IDBPDatabase<ScanDatabase>) => Promise<T>,
  ): Promise<T> {
    try {
      return await gesture(this.database);
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'InvalidStateError')) {
        throw error;
      }
      this.database = await openDatabase();
      return gesture(this.database);
    }
  }
}

function openDatabase(): Promise<IDBPDatabase<ScanDatabase>> {
  return openDB<ScanDatabase>(DATABASE, VERSION, {
    upgrade: (database) => {
      const readings = database.createObjectStore('readings', {
        keyPath: 'position',
        autoIncrement: true,
      });
      readings.createIndex('sessionId', 'sessionId');
      readings.createIndex('scanId', 'scanId', { unique: true });
    },
    // Une version plus récente de l'écran, dans un autre onglet, attend notre place.
    blocking: (_current, _blocked, event) => {
      if (event.target instanceof IDBDatabase) {
        event.target.close();
      }
    },
  });
}
