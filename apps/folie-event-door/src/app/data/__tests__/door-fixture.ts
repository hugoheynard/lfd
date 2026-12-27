import type {
  FolieEventDoorChangesView,
  FolieEventDoorKeysView,
  FolieEventDoorOpenedView,
  FolieEventDoorPassagesPayload,
  FolieEventDoorPassagesView,
  FolieEventDoorPassageView,
  FolieEventDoorSentOutcome,
  FolieEventDoorSentPassage,
  FolieEventDoorSessionView,
  FolieEventDoorTablesView,
  FolieEventDoorTicketView,
} from '@lfd/folie-event-contracts';

import { DoorFailure, type DoorFailureKind } from '../door-api';

const HOUR_MS = 60 * 60_000;
export const ACCESS_ID = 'door-a';

export function ticket(
  id: string,
  over: Partial<FolieEventDoorTicketView> = {},
): FolieEventDoorTicketView {
  return {
    id,
    code: `CODE${id.toUpperCase()}`,
    ticketTypeId: 'standard',
    state: 'valid',
    given: false,
    resold: false,
    holderName: 'Ana Lopez',
    attendeeName: null,
    firstEntryAt: null,
    firstEntryDeviceAt: null,
    firstEntryAccessId: null,
    ...over,
  };
}

/** Un accès qui finit dans une heure, sauf mention contraire. */
export function opened(endsInMs = HOUR_MS): FolieEventDoorOpenedView {
  return {
    token: `${ACCESS_ID}.secret`,
    label: 'Porte A',
    scanUntil: new Date(Date.now() + endsInMs).toISOString(),
    depositUntil: new Date(Date.now() + 7 * 24 * HOUR_MS).toISOString(),
  };
}

const NO_CHANGES = { keys: null, ticketTypes: [], tickets: [], passages: [] };

/**
 * **Le serveur de la porte, en mémoire**, avec ce qui compte pour l'écran : un
 * curseur, des passages reçus une seule fois, un compteur, et des pannes à la
 * demande.
 */
export class ServerDouble {
  readonly tickets = new Map<string, FolieEventDoorTicketView>();
  readonly passages: FolieEventDoorPassageView[] = [];
  readonly sent: FolieEventDoorPassagesPayload[] = [];
  /** Les pannes à venir, une par appel. */
  readonly failures: DoorFailureKind[] = [];
  /** La prochaine réponse se perd : le serveur a écrit, le téléphone ne le sait pas. */
  loseAnswer = false;
  over = false;
  /** Le plus de passages qu'un envoi fait passer avant de tomber en panne. */
  heaviest = Number.POSITIVE_INFINITY;
  /** Refusés en 400 dès qu'un envoi les porte. */
  readonly poison = new Set<string>();
  /** Le serveur ne comprend aucun envoi. */
  deaf = false;
  /** Les clés des billets. */
  keys: FolieEventDoorKeysView = { verificationKeys: [], withdrawnKids: [] };
  /** Le serveur ne sait pas dire ses clés : les changements en portent `null`. */
  keysUnread = false;
  /** Combien de fois la liste entière a été chargée. */
  loads = 0;
  /** Une page de changements, au plus. */
  page = 500;
  private readonly log: (FolieEventDoorTicketView | FolieEventDoorPassageView)[] = [];

  constructor(tickets: readonly FolieEventDoorTicketView[] = []) {
    for (const row of tickets) {
      this.tickets.set(row.id, row);
    }
  }

  /** Change un billet, comme l'équipe ou une autre porte le ferait. */
  change(row: FolieEventDoorTicketView): void {
    this.tickets.set(row.id, row);
    this.log.push(row);
  }

  /** Une autre porte fait passer quelqu'un. */
  elsewhere(kind: 'walk_in' | 'exit', clientId: string): void {
    this.enter({ kind, clientId, deviceAt: new Date().toISOString() }, 'door-b');
  }

  open = (): Promise<FolieEventDoorOpenedView> => this.answer(() => opened());

  session = (): Promise<FolieEventDoorSessionView> =>
    this.reading(() => {
      this.loads += 1;
      const count = (kind: string) => this.passages.filter((p) => p.kind === kind).length;
      const counts = {
        ticketEntries: count('ticket_entry'),
        walkIns: count('walk_in'),
        exits: count('exit'),
      };
      return {
        session: {
          id: 's1',
          title: { fr: 'Années 80' },
          doorsAt: new Date().toISOString(),
          startsAt: new Date().toISOString(),
          endsAt: new Date(Date.now() + HOUR_MS).toISOString(),
          maxAttendance: 800,
        },
        doors: [
          { id: ACCESS_ID, label: 'Porte A' },
          { id: 'door-b', label: 'Porte B' },
        ],
        ticketTypes: [{ id: 'standard', name: { fr: 'Entrée' } }],
        tickets: [...this.tickets.values()],
        ...this.keys,
        presence: { ...counts, present: 0, negative: false, overMaximum: false },
        cursor: String(this.log.length),
      };
    });

  changes = (_token: string, since: string): Promise<FolieEventDoorChangesView> =>
    this.reading(() => this.since(since));

  tables = (): Promise<FolieEventDoorTablesView> => Promise.resolve({ seats: [] });

  deposit = (
    _token: string,
    payload: FolieEventDoorPassagesPayload,
  ): Promise<FolieEventDoorPassagesView> =>
    this.answer(() => {
      this.sent.push(payload);
      if (this.deaf || payload.passages.some(({ clientId }) => this.poison.has(clientId))) {
        throw new DoorFailure('invalid');
      }
      if (payload.passages.length > this.heaviest) {
        throw new DoorFailure('unreachable');
      }
      const results = payload.passages.map((passage) => this.enter(passage, ACCESS_ID));
      return {
        results,
        changes: this.over
          ? { ...NO_CHANGES, cursor: payload.since, complete: true }
          : this.since(payload.since),
      };
    });

  private enter(
    passage: FolieEventDoorSentPassage,
    accessId: string,
  ): Pick<FolieEventDoorPassageView, 'clientId' | 'outcome' | 'afterService'> {
    const known = this.passages.find(
      (p) => p.accessId === accessId && p.clientId === passage.clientId,
    );
    if (known !== undefined) {
      return known;
    }
    const ticketId = 'ticketId' in passage ? passage.ticketId : null;
    const row = ticketId === null ? undefined : this.tickets.get(ticketId);
    const outcome: FolieEventDoorSentOutcome =
      passage.kind !== 'ticket_entry'
        ? passage.kind
        : row === undefined
          ? 'unknown'
          : row.state === 'valid'
            ? 'admitted'
            : row.state === 'used'
              ? 'duplicate'
              : 'cancelled';
    if (row !== undefined && outcome === 'admitted') {
      const at = passage.deviceAt;
      this.change({ ...row, state: 'used', firstEntryAt: at, firstEntryAccessId: accessId });
    }
    const { clientId, kind, deviceAt } = passage;
    const kept = { accessId, clientId, kind, ticketId, outcome, deviceAt, afterService: false };
    this.passages.push(kept);
    this.log.push(kept);
    return kept;
  }

  private since(since: string): FolieEventDoorChangesView {
    const from = Number(since);
    const page = this.log.slice(from, from + this.page);
    return {
      keys: this.keysUnread ? null : this.keys,
      ticketTypes: [],
      tickets: page.flatMap((row) => ('holderName' in row ? [row] : [])),
      passages: page.flatMap((row) => ('clientId' in row ? [row] : [])),
      cursor: String(from + page.length),
      complete: from + page.length === this.log.length,
    };
  }

  private reading<T>(work: () => T): Promise<T> {
    return this.answer(() => {
      if (this.over) {
        throw new DoorFailure('over');
      }
      return work();
    });
  }

  private answer<T>(work: () => T): Promise<T> {
    const failure = this.failures.shift();
    if (failure !== undefined) {
      return Promise.reject(new DoorFailure(failure));
    }
    try {
      const result = work();
      if (this.loseAnswer) {
        this.loseAnswer = false;
        return Promise.reject(new DoorFailure('unreachable'));
      }
      return Promise.resolve(result);
    } catch (error) {
      return Promise.reject(error instanceof Error ? error : new Error(String(error)));
    }
  }
}
