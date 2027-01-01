import { computed, inject, Injectable, signal } from '@angular/core';
import type {
  FolieEventDoorChangesView,
  FolieEventDoorKeysView,
  FolieEventDoorOpenedView,
  FolieEventDoorPassageResult,
  FolieEventDoorSentPassage,
  FolieEventDoorSessionView,
  FolieEventDoorTablesView,
} from '@lfd/folie-event-contracts';

import { DoorClock } from './door-clock';
import {
  ALL_PARTS,
  changed,
  DoorStore,
  type Kept,
  type KeptChange,
  MemoryDoorStore,
  NAMED_PARTS,
  NOTHING_KEPT,
} from './door-store';
import { accessIdOf, isWaiting, type KeptAccess, type KeptPassage, type KeptSession } from './kept';
import type { VerdictKind } from './judge';
import { type NightRecap, nightRecap } from './night';
import { plusPassages, presenceOf } from './presence';

/** Le curseur d'un téléphone qui n'a encore rien lu. */
const NOTHING_READ = '0';

/** Un passage à garder, avant que le téléphone le numérote et le date. */
export type NewPassage = Pick<KeptPassage, 'kind' | 'qr' | 'ticketId' | 'forced'>;

/** Un refus suivi d'effet, pour les derniers passages : en mémoire seulement. */
export interface Refusal {
  readonly at: string;
  readonly ticketId: string | null;
  readonly kind: VerdictKind;
}
/** L'écran n'en montre que trois. */
const REFUSALS_SHOWN_MAX = 3;

/**
 * **Ce que la porte sait et garde** (`plan-scan.md`, § 2 et § 4) : l'état en
 * mémoire, que les écrans lisent, et sa copie sur le téléphone. Toute écriture
 * passe par ici ; aucun appel réseau n'en part.
 */
@Injectable({ providedIn: 'root' })
export class DoorDesk {
  private readonly clock = inject(DoorClock);
  private readonly kept = signal<Kept>(NOTHING_KEPT);
  private store: DoorStore = new MemoryDoorStore();

  /** La dernière écriture a échoué : ce qui suit ne tient qu'en mémoire. */
  readonly storageFailed = signal(false);
  readonly durable = signal(false);
  /** Pourquoi le téléphone est vide : l'écran d'ouverture le dit une fois. */
  readonly ended = signal<'all_received' | 'given_back' | null>(null);

  /** Les derniers refus, le plus récent à la fin. */
  readonly refusals = signal<readonly Refusal[]>([]);
  /** Les passages qu'on peut encore annuler : gardés, mais retenus. Éteint, le téléphone les enverra. */
  private readonly held = signal<ReadonlySet<string>>(new Set());
  /** Le bilan d'une soirée toute reçue : le téléphone n'en garde rien, l'écran seul le montre. */
  private readonly finished = signal<NightRecap | null>(null);

  readonly access = computed(() => this.kept().access);
  readonly session = computed(() => this.kept().session);
  readonly tickets = computed(() => new Map(this.kept().tickets.map((t) => [t.id, t])));
  readonly seats = computed(() => new Map(this.kept().seats.map((s) => [s.ticketId, s])));
  readonly passages = computed(() => this.kept().passages);
  readonly waiting = computed(() => this.passages().filter(isWaiting));
  /** Ce qui peut partir maintenant. */
  readonly sendable = computed(() =>
    this.waiting().filter(({ clientId }) => !this.held().has(clientId)),
  );
  readonly setAside = computed(() => this.passages().filter(({ setAside }) => setAside));
  /** Les entrées faites ici, par billet : la première. */
  readonly entriesHere = computed(
    () =>
      new Map(
        [...this.passages()]
          .reverse()
          .flatMap((passage): readonly [string, KeptPassage][] =>
            passage.ticketId === null ? [] : [[passage.ticketId, passage]],
          ),
      ),
  );
  readonly presence = computed(() => {
    const session = this.session();
    return session === null ? null : presenceOf(session.presence, this.passages());
  });
  /** Les verts que le serveur a classés autrement : la porte ne pouvait pas le savoir. */
  readonly reported = computed(() =>
    this.passages().filter(
      ({ outcome, forced, kind }) =>
        !forced && kind === 'ticket_entry' && outcome !== null && outcome !== 'admitted',
    ),
  );

  /** Le bilan de la porte, une fois la séance finie. */
  readonly recap = computed(() => {
    const access = this.access();
    return access?.state === 'over' ? this.recapOf(access) : this.finished();
  });

  /** Reprend ce que le téléphone gardait ; une séance finie s'efface avant tout affichage. */
  async start(store: DoorStore): Promise<void> {
    this.store = store;
    this.durable.set(store.durable);
    const kept = await store.load();
    if (kept.access !== null) {
      this.clock.resume(kept.access.clockOffset);
    }
    if (kept.access?.state === 'open' && this.isOver(kept.access)) {
      await this.write(leaving(kept, 'over'), kept);
      return;
    }
    this.kept.set(kept);
  }

  isOver({ scanUntil }: KeptAccess): boolean {
    return this.clock.now().getTime() >= Date.parse(scanUntil);
  }

  /**
   * L'accès, dès qu'il est ouvert : son code ne sert qu'une fois, et la liste
   * peut ne pas se charger tout de suite.
   */
  async keep(opened: FolieEventDoorOpenedView): Promise<void> {
    const access: KeptAccess = {
      ...opened,
      accessId: accessIdOf(opened.token),
      state: 'open',
      cursor: NOTHING_READ,
      clockOffset: this.clock.offset(),
    };
    this.ended.set(null);
    this.finished.set(null);
    await this.write({ clear: ALL_PARTS, access }, NOTHING_KEPT);
  }

  /**
   * La liste entière, relue. À n'appeler que **la file vidée** : le compteur
   * reçu contient alors tous nos passages classés, et eux seuls.
   */
  async reload(accessId: string, view: FolieEventDoorSessionView): Promise<void> {
    const access = this.access();
    if (access?.state === 'open' && access.accessId === accessId) {
      await this.write({
        clear: ['tickets'],
        ...sessionChange(access, view),
        passages: this.passages().map((p) => (p.outcome === null ? p : { ...p, seen: true })),
      });
    }
  }

  async seat({ seats }: FolieEventDoorTablesView): Promise<void> {
    if (this.access()?.state === 'open') {
      await this.write({ clear: ['seats'], seats });
    }
  }

  /**
   * Garde un passage ; résolu quand il est écrit, ou quand on sait qu'il ne le sera pas.
   * @param hold retenu jusqu'à `release` : il compte déjà, mais ne part pas.
   */
  async record(passage: NewPassage, hold = false): Promise<KeptPassage> {
    const recorded: KeptPassage = {
      ...passage,
      clientId: crypto.randomUUID(),
      deviceAt: this.clock.now().toISOString(),
      outcome: null,
      seen: false,
      setAside: false,
    };
    if (hold) {
      this.held.update((held) => new Set([...held, recorded.clientId]));
    }
    await this.write({ passages: [recorded] });
    return recorded;
  }

  /** Ce passage peut partir ; sans nom, tous le peuvent. */
  release(clientId?: string): void {
    this.held.update(
      (held) => new Set(clientId === undefined ? [] : [...held].filter((id) => id !== clientId)),
    );
  }

  /** Retire un passage encore retenu ; `false` : il est peut-être déjà parti, il reste. */
  async undo(clientId: string): Promise<boolean> {
    if (!this.held().has(clientId)) {
      return false;
    }
    await this.write({ undone: clientId });
    this.release(clientId);
    return true;
  }

  /** On n'a pas fait entrer : le nombre se garde, le billet non. */
  async refuse(ticketId: string | null, kind: VerdictKind): Promise<void> {
    const at = this.clock.now().toISOString();
    this.refusals.update((past) => [...past, { at, ticketId, kind }].slice(-REFUSALS_SHOWN_MAX));
    const access = this.access();
    if (access?.state === 'open') {
      await this.write({ access: { ...access, refusals: (access.refusals ?? 0) + 1 } });
    }
  }

  /** Les changements reçus, et le classement de ce qu'on vient d'envoyer. */
  async receive(
    accessId: string,
    changes: FolieEventDoorChangesView,
    results: readonly FolieEventDoorPassageResult[] = [],
  ): Promise<void> {
    const { access, session } = this.kept();
    // Le téléphone a pu être rendu, puis rouvert, pendant l'appel.
    if (access?.accessId !== accessId) {
      return;
    }
    const outcomes = new Map(results.map(({ clientId, outcome }) => [clientId, outcome]));
    const back = new Set(
      changes.passages.flatMap((p) => (p.accessId === accessId ? [p.clientId] : [])),
    );
    const touched = this.passages()
      .filter(({ clientId }) => outcomes.has(clientId) || back.has(clientId))
      .map((passage) => ({
        ...passage,
        outcome: outcomes.get(passage.clientId) ?? passage.outcome,
        seen: passage.seen || back.has(passage.clientId),
      }));
    const keys = newKeys(session, changes.keys);
    // Rien n'a bougé : une lecture toutes les 30 s n'écrit pas sur le téléphone.
    if (touched.length === 0 && keys === null && changes.cursor === access.cursor) {
      return;
    }
    const moved = { ...access, cursor: changes.cursor, clockOffset: this.clock.offset() };
    if (session === null || access.state !== 'open') {
      // La séance est finie : ce qui arrive encore peut porter un nom.
      await this.write({ access: moved, passages: touched });
      return;
    }
    const types = new Map(
      [...session.ticketTypes, ...changes.ticketTypes].map((type) => [type.id, type]),
    );
    await this.write({
      access: moved,
      session: {
        ...session,
        ...keys,
        ticketTypes: [...types.values()],
        presence: plusPassages(session.presence, changes.passages),
      },
      tickets: changes.tickets,
      passages: touched,
    });
  }

  /** Le serveur refuse ce passage, seul : il n'arrête pas les autres. */
  async putAside(clientIds: ReadonlySet<string>, setAside: boolean): Promise<void> {
    const passages = this.passages().filter(({ clientId }) => clientIds.has(clientId));
    await this.write({ passages: passages.map((passage) => ({ ...passage, setAside })) });
  }

  /** La liste et ses noms s'effacent ; les passages restent. */
  async leave(accessId: string, state: 'over' | 'cut'): Promise<void> {
    if (this.access()?.accessId === accessId) {
      this.refusals.set([]);
      await this.write(leaving(this.kept(), state));
    }
  }

  /** Plus rien sur ce téléphone ; tout reçu, le bilan reste à l'écran. */
  async forget(why: 'all_received' | 'given_back'): Promise<void> {
    const access = this.access();
    this.finished.set(why === 'all_received' && access !== null ? this.recapOf(access) : null);
    this.refusals.set([]);
    this.ended.set(why);
    await this.write({ clear: ALL_PARTS }, NOTHING_KEPT);
  }

  /** Le bilan est lu. Tout est reçu, mais l'accès attend encore son dernier échange : il part aussi. */
  async closeRecap(): Promise<void> {
    if (
      this.access()?.state === 'over' &&
      this.waiting().length === 0 &&
      this.setAside().length === 0
    ) {
      await this.forget('all_received');
    }
    this.finished.set(null);
  }

  private recapOf({ label, refusals }: KeptAccess): NightRecap {
    return nightRecap(label, this.passages(), refusals ?? 0);
  }

  /**
   * L'écran d'abord, puis le téléphone. Une écriture manquée laisse la mémoire
   * en avance : la suivante réécrit tout, sans quoi un changement sauté ne
   * reviendrait jamais.
   */
  private async write(change: KeptChange, from: Kept = this.kept()): Promise<void> {
    const next = changed(from, change);
    this.kept.set(next);
    try {
      await this.store.write(this.storageFailed() ? whole(next) : change);
      this.storageFailed.set(false);
    } catch {
      this.storageFailed.set(true);
    }
  }
}

function sessionChange(access: KeptAccess, view: FolieEventDoorSessionView): KeptChange {
  const { session, doors, verificationKeys, withdrawnKids, ticketTypes } = view;
  const { tickets, presence, cursor } = view;
  const { ticketEntries, walkIns, exits } = presence;
  return {
    access: { ...access, cursor },
    session: {
      session,
      doors,
      verificationKeys,
      withdrawnKids,
      ticketTypes,
      presence: { ticketEntries, walkIns, exits },
    },
    tickets,
  };
}

/**
 * Les clés à garder à la place des nôtres ; `null` : les mêmes, ou le serveur ne
 * les dit pas. Un retrait n'avance pas le curseur : il se voit ici, ou pas du tout.
 */
function newKeys(
  held: KeptSession | null,
  received: FolieEventDoorKeysView | null | undefined,
): FolieEventDoorKeysView | null {
  if (held === null || !received) {
    return null;
  }
  const { verificationKeys, withdrawnKids } = received;
  return fingerprint(held) === fingerprint(received) ? null : { verificationKeys, withdrawnKids };
}

function fingerprint({
  verificationKeys,
  withdrawnKids,
}: Pick<KeptSession, 'verificationKeys' | 'withdrawnKids'>): string {
  const keys = verificationKeys.map(({ kid, spki }) => `${kid} ${spki}`).sort();
  return JSON.stringify([keys, [...(withdrawnKids ?? [])].sort()]);
}

function leaving({ access }: Kept, state: 'over' | 'cut'): KeptChange {
  return { clear: NAMED_PARTS, ...(access === null ? {} : { access: { ...access, state } }) };
}

function whole({ access, session, tickets, seats, passages }: Kept): KeptChange {
  return {
    clear: ALL_PARTS,
    ...(access === null ? {} : { access }),
    ...(session === null ? {} : { session }),
    tickets,
    seats,
    passages,
  };
}

/** Le passage tel qu'il part au serveur. */
export function sentOf({
  clientId,
  deviceAt,
  kind,
  qr,
  ticketId,
}: KeptPassage): FolieEventDoorSentPassage {
  if (kind !== 'ticket_entry') {
    return { clientId, deviceAt, kind };
  }
  return qr === null
    ? { clientId, deviceAt, kind, ticketId: ticketId ?? '' }
    : { clientId, deviceAt, kind, qr };
}
