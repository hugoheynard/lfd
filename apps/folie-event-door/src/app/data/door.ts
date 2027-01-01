import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';

import type { Arrival } from './arrival';
import { DoorApi, DoorFailure, type DoorFailureKind } from './door-api';
import { DoorClock } from './door-clock';
import { DoorDesk } from './door-desk';
import { DoorStore, MemoryDoorStore } from './door-store';
import { DoorSync } from './door-sync';
import { type Designated, judge, type Verdict, worthRefreshing } from './judge';
import { ticketQrOf } from './qr-token';
import { TicketVerifier } from './ticket-verifier';

/** Où en est ce téléphone. */
export type DoorPhase = 'starting' | 'another_tab' | 'closed' | 'open' | 'over' | 'cut';

const LOCK = 'folie-event-door';
/** La fin de la séance se vérifie sans réseau. */
const END_CHECK_MS = 5_000;
/** Le temps d'annuler une sortie ou une entrée sans billet : elle ne part pas avant. */
export const UNDO_MS = 5_000;

/** **La porte**, telle que les écrans l'utilisent : ouvrir, juger, faire entrer, rendre. */
@Injectable({ providedIn: 'root' })
export class Door {
  private readonly api = inject(DoorApi);
  private readonly clock = inject(DoorClock);
  private readonly desk = inject(DoorDesk);
  private readonly sync = inject(DoorSync);
  private readonly verifier = inject(TicketVerifier);
  private readonly destroyRef = inject(DestroyRef);

  private readonly started = signal<'no' | 'another_tab' | 'yes'>('no');
  readonly phase = computed((): DoorPhase => {
    const started = this.started();
    if (started !== 'yes') {
      return started === 'no' ? 'starting' : 'another_tab';
    }
    return this.desk.access()?.state ?? 'closed';
  });

  /** @param open ouvre la garde du téléphone ; refusée, la porte tient en mémoire et le dit. */
  async start(open: () => Promise<DoorStore>): Promise<void> {
    if (!(await onlyTab())) {
      this.started.set('another_tab');
      return;
    }
    try {
      await this.desk.start(await open());
    } catch {
      await this.desk.start(new MemoryDoorStore());
    }
    this.started.set('yes');
    this.sync.start();
    const timer = setInterval(() => void this.checkEnd(), END_CHECK_MS);
    this.destroyRef.onDestroy(() => clearInterval(timer));
  }

  /** L'ouverture demandée par « Scanner » : en cours, ou pourquoi elle n'a pas eu lieu. */
  readonly arriving = signal(false);
  readonly arrivalRefusal = signal<DoorFailureKind | 'other_session' | null>(null);

  /**
   * On vient de « Scanner » : ouvre la séance demandée. Un téléphone qui la tient déjà la
   * garde, et celui qui en tient une autre aussi : ses passages d'abord.
   */
  async arrive({ code, sessionId }: Arrival): Promise<void> {
    const phase = this.phase();
    if (phase !== 'closed') {
      const held = this.desk.session()?.session.id;
      if (phase !== 'another_tab' && held !== sessionId) {
        this.arrivalRefusal.set('other_session');
      }
      return;
    }
    this.arriving.set(true);
    try {
      await this.openWith(code);
    } catch (error) {
      this.arrivalRefusal.set(error instanceof DoorFailure ? error.kind : 'unreachable');
    } finally {
      this.arriving.set(false);
    }
  }

  /** @throws {DoorFailure} code refusé, ou pas de réseau. */
  async openWith(code: string): Promise<void> {
    const opened = await this.api.open(code.trim());
    // Le code ne sert qu'une fois : l'accès se garde avant de charger la liste.
    await this.desk.keep(opened);
    await this.loadList();
  }

  /** Charge, ou recharge, la liste entière. */
  async loadList(): Promise<boolean> {
    const done = await this.sync.refresh('full', null);
    const token = this.desk.access()?.token;
    if (done && token !== undefined) {
      await this.sync.readTables(token);
    }
    this.sync.plan();
    return done;
  }

  /** Le verdict d'un code lu. */
  async read(text: string): Promise<Verdict> {
    const ticket = ticketQrOf(text);
    if (ticket === null) {
      return this.judged({ by: 'other_code' });
    }
    const designate = async (): Promise<Designated> => {
      const session = this.desk.session();
      return {
        by: 'qr',
        qr: ticket.qr,
        ticketId: ticket.ticketId,
        signature: await this.verifier.check(
          ticket,
          session?.verificationKeys ?? [],
          session?.withdrawnKids,
        ),
      };
    };
    const verdict = this.judged(await designate());
    const what = worthRefreshing(verdict);
    return what !== null && (await this.sync.refresh(what))
      ? this.judged(await designate())
      : verdict;
  }

  /** Le verdict d'un billet trouvé par son nom. */
  find(ticketId: string): Verdict {
    return this.judged({ by: 'search', ticketId });
  }

  /** La personne entre : écrit avant que l'écran le dise. */
  async letIn({ kind, designated }: Verdict): Promise<void> {
    const forced = kind !== 'enter';
    await this.desk.record(
      designated.by === 'other_code'
        ? { kind: 'walk_in', qr: null, ticketId: null, forced }
        : {
            kind: 'ticket_entry',
            qr: designated.by === 'qr' ? designated.qr : null,
            ticketId: designated.ticketId,
            forced,
          },
    );
    this.sync.plan();
  }

  /** Une entrée sans billet, ou une sortie ; rend de quoi l'annuler pendant `UNDO_MS`. */
  async count(kind: 'walk_in' | 'exit'): Promise<string> {
    const { clientId } = await this.desk.record(
      { kind, qr: null, ticketId: null, forced: false },
      true,
    );
    setTimeout(() => {
      this.desk.release(clientId);
      this.sync.plan();
    }, UNDO_MS);
    return clientId;
  }

  /** Annule un passage que le serveur n'a pas ; `false` : trop tard. */
  undo(clientId: string): Promise<boolean> {
    return this.desk.undo(clientId);
  }

  /**
   * On ne fait pas entrer. Un code quelconque ne compte pas : c'est ainsi qu'on
   * essaie la caméra avant l'ouverture.
   */
  async refuse({ kind, ticket }: Verdict): Promise<void> {
    if (kind !== 'not_a_ticket' && kind !== 'enter') {
      await this.desk.refuse(ticket?.id ?? null, kind);
    }
  }

  /** Recharge la liste et juge de nouveau ; `null` : la liste n'a pas pu être relue. */
  async reread({ designated }: Verdict): Promise<Verdict | null> {
    return designated.by === 'qr' && (await this.loadList()) ? this.read(designated.qr) : null;
  }

  /** Envoie ce qui attend ; combien il en reste. */
  async sendAll(): Promise<number> {
    await this.sync.flush();
    return this.desk.waiting().length + this.desk.setAside().length;
  }

  /** Renvoie ce que le serveur avait refusé. */
  async retryAside(): Promise<void> {
    await this.desk.putAside(new Set(this.desk.setAside().map((p) => p.clientId)), false);
    this.sync.soon();
  }

  /** Efface tout, passages compris : le geste a dit combien seraient perdus. */
  async giveBack(): Promise<void> {
    await this.desk.forget('given_back');
  }

  private judged(designated: Designated): Verdict {
    return judge(designated, {
      session: { doors: this.desk.session()?.doors ?? [] },
      tickets: this.desk.tickets(),
      entriesHere: this.desk.entriesHere(),
    });
  }

  private async checkEnd(): Promise<void> {
    const access = this.desk.access();
    if (access?.state === 'open' && this.desk.isOver(access)) {
      await this.desk.leave(access.accessId, 'over');
      this.sync.soon();
    }
  }

  /** L'heure de la porte, pour les écrans. */
  now(): Date {
    return this.clock.now();
  }
}

/**
 * Deux onglets enverraient chacun leurs passages et ne se verraient pas : le
 * premier garde le verrou jusqu'à sa fermeture.
 */
function onlyTab(): Promise<boolean> {
  if (!('locks' in navigator)) {
    return Promise.resolve(true);
  }
  return new Promise((resolve) => {
    void navigator.locks.request(LOCK, { ifAvailable: true }, (lock) => {
      resolve(lock !== null);
      return lock === null ? undefined : new Promise<never>(() => undefined);
    });
  });
}
