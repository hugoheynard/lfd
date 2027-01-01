import type { FolieEventDoorTicketView } from '@lfd/folie-event-contracts';
import { type DBSchema, type IDBPDatabase, openDB } from 'idb';

import {
  ALL_PARTS,
  DoorStore,
  type Kept,
  type KeptChange,
  type KeptPart,
  type KeptSeat,
} from './door-store';
import type { KeptAccess, KeptPassage, KeptSession } from './kept';

const DATABASE = 'folie-event-door';
/** Le schéma ne fait que s'étendre : aucune version n'efface `passages`. */
const VERSION = 1;
/** `access` et `session` n'ont qu'une ligne. */
const ONLY = 'only';

interface DoorDatabase extends DBSchema {
  access: { key: string; value: KeptAccess };
  session: { key: string; value: KeptSession };
  tickets: { key: string; value: FolieEventDoorTicketView };
  seats: { key: string; value: KeptSeat };
  passages: { key: string; value: KeptPassage };
}

/**
 * **IndexedDB** : survit à un rechargement et à un téléphone éteint. Une
 * écriture se résout à la fin de sa transaction, demandée `strict` : sur le
 * disque, pas seulement en mémoire.
 */
export class IndexedDbDoorStore extends DoorStore {
  override readonly durable: boolean = true;
  private constructor(private database: IDBPDatabase<DoorDatabase>) {
    super();
  }

  /** @throws si ce navigateur n'offre pas IndexedDB à la page. */
  static async open(): Promise<IndexedDbDoorStore> {
    return new IndexedDbDoorStore(await openDatabase());
  }

  override load(): Promise<Kept> {
    return this.attempt(async (database) => {
      const tx = database.transaction([...ALL_PARTS]);
      const [access, session, tickets, seats, passages] = await Promise.all([
        tx.objectStore('access').get(ONLY),
        tx.objectStore('session').get(ONLY),
        tx.objectStore('tickets').getAll(),
        tx.objectStore('seats').getAll(),
        tx.objectStore('passages').getAll(),
      ]);
      return { access: access ?? null, session: session ?? null, tickets, seats, passages };
    });
  }

  override write(change: KeptChange): Promise<void> {
    return this.attempt(async (database) => {
      const tx = database.transaction(partsOf(change), 'readwrite', { durability: 'strict' });
      const writes: Promise<unknown>[] = (change.clear ?? []).map((part) =>
        tx.objectStore(part).clear(),
      );
      if (change.access !== undefined) {
        writes.push(tx.objectStore('access').put(change.access, ONLY));
      }
      if (change.session !== undefined) {
        writes.push(tx.objectStore('session').put(change.session, ONLY));
      }
      writes.push(
        ...(change.tickets ?? []).map((row) => tx.objectStore('tickets').put(row)),
        ...(change.seats ?? []).map((row) => tx.objectStore('seats').put(row)),
        ...(change.passages ?? []).map((row) => tx.objectStore('passages').put(row)),
      );
      if (change.undone !== undefined) {
        writes.push(tx.objectStore('passages').delete(change.undone));
      }
      await Promise.all([...writes, tx.done]);
    });
  }

  /**
   * Safari ferme la base d'une page restée en arrière-plan : un geste refusé sur
   * une base fermée la rouvre et repart, une fois. Les autres refus remontent.
   */
  private async attempt<T>(
    gesture: (database: IDBPDatabase<DoorDatabase>) => Promise<T>,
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

function partsOf(change: KeptChange): KeptPart[] {
  const cleared = new Set(change.clear);
  const parts = ALL_PARTS.filter(
    (part) =>
      cleared.has(part) ||
      change[part] !== undefined ||
      (part === 'passages' && change.undone !== undefined),
  );
  // Une transaction sans table lève : une écriture vide n'en ouvre qu'une, pour rien.
  return parts.length === 0 ? ['access'] : parts;
}

function openDatabase(): Promise<IDBPDatabase<DoorDatabase>> {
  return openDB<DoorDatabase>(DATABASE, VERSION, {
    upgrade: (database) => {
      database.createObjectStore('access');
      database.createObjectStore('session');
      database.createObjectStore('tickets', { keyPath: 'id' });
      database.createObjectStore('seats', { keyPath: 'ticketId' });
      database.createObjectStore('passages', { keyPath: 'clientId' });
    },
  });
}
