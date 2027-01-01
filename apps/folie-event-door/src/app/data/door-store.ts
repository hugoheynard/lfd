import type { FolieEventDoorSeatView, FolieEventDoorTicketView } from '@lfd/folie-event-contracts';

import type { KeptAccess, KeptPassage, KeptSession } from './kept';

export type KeptSeat = FolieEventDoorSeatView & { readonly ticketId: string };

/** Tout ce que le téléphone garde. */
export interface Kept {
  readonly access: KeptAccess | null;
  readonly session: KeptSession | null;
  readonly tickets: readonly FolieEventDoorTicketView[];
  readonly seats: readonly KeptSeat[];
  readonly passages: readonly KeptPassage[];
}

/** Rien n'est ouvert sur ce téléphone. */
export const NOTHING_KEPT: Kept = {
  access: null,
  session: null,
  tickets: [],
  seats: [],
  passages: [],
};

/** Ce qu'une écriture change ; un champ absent ne bouge pas. */
export interface KeptChange {
  readonly access?: KeptAccess;
  readonly session?: KeptSession;
  /** Ajoutés, ou remplacés par leur identifiant. */
  readonly tickets?: readonly FolieEventDoorTicketView[];
  readonly passages?: readonly KeptPassage[];
  /** Un passage annulé avant de partir, par son `clientId` : le serveur n'en a rien su. */
  readonly undone?: string;
  readonly seats?: readonly KeptSeat[];
  /** Vidés d'abord : la liste s'efface à la fin de la séance, les passages restent. */
  readonly clear?: readonly KeptPart[];
}

export type KeptPart = keyof Kept;

/** Tout ce qui porte un nom. */
export const NAMED_PARTS: readonly KeptPart[] = ['session', 'tickets', 'seats'];
export const ALL_PARTS: readonly KeptPart[] = ['access', ...NAMED_PARTS, 'passages'];

/**
 * **Ce que le téléphone garde** (`plan-scan.md`, § 2). Une écriture est tout ou
 * rien : le curseur, le compteur et les passages classés avancent ensemble.
 */
export abstract class DoorStore {
  /** Survit-il à un téléphone qui s'éteint ? */
  abstract readonly durable: boolean;
  abstract load(): Promise<Kept>;
  /** Se résout quand tout est écrit. */
  abstract write(change: KeptChange): Promise<void>;
}

/** Sans garde : le recours d'un navigateur qui refuse IndexedDB, et la doublure des tests. */
export class MemoryDoorStore extends DoorStore {
  override readonly durable: boolean = false;
  constructor(private kept: Kept = NOTHING_KEPT) {
    super();
  }

  override load(): Promise<Kept> {
    return Promise.resolve(this.kept);
  }

  override write(change: KeptChange): Promise<void> {
    this.kept = changed(this.kept, change);
    return Promise.resolve();
  }
}

/** Ce qui est gardé après cette écriture. */
export function changed(kept: Kept, change: KeptChange): Kept {
  const cleared = new Set(change.clear);
  const from = Object.fromEntries(
    ALL_PARTS.filter((part) => cleared.has(part)).map((part) => [part, NOTHING_KEPT[part]]),
  );
  const base: Kept = { ...kept, ...from };
  return {
    access: change.access ?? base.access,
    session: change.session ?? base.session,
    tickets: merged(base.tickets, change.tickets, ({ id }) => id),
    seats: merged(base.seats, change.seats, ({ ticketId }) => ticketId),
    passages: withoutUndone(
      merged(base.passages, change.passages, ({ clientId }) => clientId),
      change.undone,
    ),
  };
}

function withoutUndone(
  passages: readonly KeptPassage[],
  undone: string | undefined,
): readonly KeptPassage[] {
  return undone === undefined ? passages : passages.filter(({ clientId }) => clientId !== undone);
}

function merged<T>(
  kept: readonly T[],
  added: readonly T[] | undefined,
  key: (item: T) => string,
): readonly T[] {
  return added === undefined || added.length === 0
    ? kept
    : [...new Map([...kept, ...added].map((item) => [key(item), item])).values()];
}
