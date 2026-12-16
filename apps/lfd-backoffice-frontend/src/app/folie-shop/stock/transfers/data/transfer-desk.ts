import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';
import type {
  FolieShopPickingListView,
  FolieShopTransferScanPhase,
  FolieShopTransferView,
} from '@lfd/backoffice-contracts';

import { PermissionsStore } from '../../../../auth/permissions.store';
import { type QueuedReading, SCAN_CODE_MAX_LENGTH } from '../../scan/data/scan-reading';
import type { ScanSession } from '../../scan/data/scan-session';
import { ScanSessions } from '../../scan/data/scan-sessions.service';
import type { ScanVerdict } from '../../scan/data/scan-verdict';
import { binOf } from './transfer-rows';
import { verdictAtOnce, verdictOnReturn } from './transfer-verdicts';
import { TransfersService } from './transfers.service';

const PHASES: readonly FolieShopTransferScanPhase[] = ['picking', 'arrival'];

type Sessions = Readonly<Record<FolieShopTransferScanPhase, ScanSession>>;

/** Le nom d'un comptage de transfert dans la file du poste. */
export function transferSessionId(id: string, phase: FolieShopTransferScanPhase): string {
  return `transfer:${id}:${phase}`;
}

/** Les lectures d'un transfert qui attendent sur ce poste, ses deux comptages ensemble. */
export function transferWaiting(counts: ReadonlyMap<string, number>, id: string): number {
  return PHASES.reduce((sum, phase) => sum + (counts.get(transferSessionId(id, phase)) ?? 0), 0);
}

/**
 * **Le transfert ouvert à l'écran** : ce que le serveur dit, et les deux
 * comptages de ce poste. Les deux s'ouvrent toujours : un autre poste a pu
 * expédier pendant que des lectures du prélèvement attendaient ici. Fourni par
 * la page, il se ferme avec elle.
 */
@Injectable()
export class TransferDesk {
  private readonly api = inject(TransfersService);
  private readonly queues = inject(ScanSessions);
  private readonly permissions = inject(PermissionsStore);

  private readonly view = signal<FolieShopTransferView | null>(null);
  private readonly list = signal<FolieShopPickingListView | null>(null);
  private readonly counting = signal<Sessions | null>(null);
  private readonly answer = signal<ScanVerdict | null>(null);
  private readonly outdated = signal(false);
  /** Envoyées, et pas encore vues dans une relecture. */
  private unseen: readonly QueuedReading[] = [];
  private readonly warned = new Set<string>();
  private reading = 0;
  private opened: string | null = null;

  readonly transfer = this.view.asReadonly();
  /** La liste de prélèvement ; `null` hors d'un transfert préparé. */
  readonly pickingList = this.list.asReadonly();
  readonly sessions = this.counting.asReadonly();
  readonly verdict = this.answer.asReadonly();
  /** La dernière relecture a échoué : les chiffres datent d'avant. */
  readonly stale = this.outdated.asReadonly();

  /** Le comptage ouvert ; `null` : on ne compte pas dans cet état. */
  readonly phase = computed<FolieShopTransferScanPhase | null>(() => {
    const status = this.view()?.status;
    if (status === 'prepared') {
      return 'picking';
    }
    return status === 'shipped' ? 'arrival' : null;
  });
  private readonly session = computed(() => {
    const phase = this.phase();
    return phase === null ? null : (this.counting()?.[phase] ?? null);
  });
  /** Les lectures du comptage ouvert, pas encore au serveur. */
  readonly waiting = computed(() => this.session()?.waiting() ?? []);

  /** Pourquoi un geste qui dépend du compté doit attendre ; `null` : rien ne l'empêche. */
  readonly holdsBack = computed<string | null>(() => {
    const phase = this.phase();
    if (phase === null) {
      return this.staleReason();
    }
    const session = this.session();
    return session === null
      ? 'Les lectures gardées sur ce poste se relisent.'
      : (session.holdsBack() ?? this.staleReason());
  });

  /** Pourquoi annuler doit attendre : des lectures du prélèvement n'auraient plus où aller. */
  readonly cancelHeld = computed<string | null>(
    () => this.counting()?.picking.holdsBack() ?? this.staleReason(),
  );

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.opened = null;
      this.closeSessions();
    });
  }

  /** @throws ce que l'API a refusé : la page montre l'échec. */
  async open(id: string): Promise<void> {
    this.opened = id;
    this.closeSessions();
    this.view.set(null);
    this.list.set(null);
    this.answer.set(null);
    this.unseen = [];
    this.warned.clear();
    const [transfer, list] = await this.read(id);
    if (this.opened !== id) {
      return;
    }
    this.view.set(transfer);
    this.list.set(list);
    this.outdated.set(false);
    const me = this.permissions.identity();
    if (me === null || !this.permissions.can('folie_shop_stock:write')) {
      // Qui ne fait que lire n'envoie rien : la file reste à qui a compté.
      return;
    }
    const user = { id: me.id, name: `${me.firstName} ${me.lastName}`.trim() };
    const [picking, arrival] = await Promise.all([
      this.openSession(id, 'picking', user),
      this.openSession(id, 'arrival', user),
    ]);
    if (this.opened === id) {
      this.counting.set({ picking, arrival });
    } else {
      picking.close();
      arrival.close();
    }
  }

  /** @param binId l'adresse où la pièce est prise ; `null` à l'arrivée. */
  async scan(code: string, binId: string | null): Promise<void> {
    const session = this.session();
    const phase = this.phase();
    if (session === null || phase === null) {
      this.refuse(`Le comptage n’est pas encore prêt. Scannez à nouveau ${code}.`);
      return;
    }
    const outcome = await session.record(code, binId === null ? {} : { binId });
    if (outcome !== 'kept') {
      this.refuse(
        outcome === 'too_long'
          ? `Ce code dépasse ${String(SCAN_CODE_MAX_LENGTH)} caractères : il n’est pas compté. Comptez la pièce à la main.`
          : `Ce poste n’a pas pu garder la lecture de ${code} : elle n’est pas comptée. Scannez à nouveau, ou rechargez la page.`,
      );
      return;
    }
    const transfer = this.view();
    if (transfer !== null) {
      const verdict = verdictAtOnce(code, phase, transfer, session.waiting());
      if (verdict.tone === 'refused') {
        this.warned.add(code);
      }
      this.answer.set(verdict);
    }
  }

  /** Une réponse de l'écran à ce qui n'est pas une pièce : une adresse, ou une adresse qui manque. */
  say(verdict: ScanVerdict): void {
    this.answer.set(verdict);
  }

  /** Relit sans vider l'écran ; un échec garde les chiffres, et le dit. */
  async refresh(): Promise<void> {
    const id = this.opened;
    const before = this.view();
    if (id === null || before === null) {
      return;
    }
    this.reading += 1;
    const reading = this.reading;
    const sent = this.unseen;
    const phase = this.phase();
    try {
      const [after, list] = await this.read(id);
      if (reading !== this.reading || this.opened !== id) {
        return;
      }
      this.view.set(after);
      this.list.set(list);
      this.outdated.set(false);
      this.unseen = this.unseen.filter((candidate) => !sent.includes(candidate));
      if (after.status !== before.status) {
        this.answer.set(null);
        this.warned.clear();
        // Refusées dans l'état d'avant, des lectures peuvent passer dans celui-ci.
        void this.session()?.retry();
      } else if (phase !== null && sent.length > 0) {
        this.precise(verdictOnReturn(phase, before, after, sent, this.warned));
      }
    } catch {
      if (reading === this.reading && this.opened === id) {
        this.outdated.set(true);
      }
    }
  }

  private async read(
    id: string,
  ): Promise<readonly [FolieShopTransferView, FolieShopPickingListView | null]> {
    const transfer = await this.api.one(id);
    return [transfer, transfer.status === 'prepared' ? await this.api.pickingList(id) : null];
  }

  private openSession(
    id: string,
    phase: FolieShopTransferScanPhase,
    user: { readonly id: string; readonly name: string },
  ): Promise<ScanSession> {
    return this.queues.open({
      sessionId: transferSessionId(id, phase),
      user,
      send: (readings) =>
        phase === 'picking'
          ? this.api.sendPickScans(id, {
              scans: readings.map((reading) => ({
                scanId: reading.scanId,
                code: reading.code,
                binId: binOf(reading),
              })),
            })
          : this.api.sendArrivalScans(id, {
              scans: readings.map(({ scanId, code }) => ({ scanId, code })),
            }),
      sent: (readings) => {
        this.unseen = [...this.unseen, ...readings];
        void this.refresh();
      },
    });
  }

  private closeSessions(): void {
    const sessions = this.counting();
    sessions?.picking.close();
    sessions?.arrival.close();
    this.counting.set(null);
  }

  private staleReason(): string | null {
    return this.outdated() ? 'Les chiffres affichés ne sont plus à jour : actualisez-les.' : null;
  }

  private refuse(message: string): void {
    this.answer.set({ tone: 'refused', message });
  }

  /** Une précision ne recouvre pas la réponse à une lecture plus récente. */
  private precise(verdict: ScanVerdict | null): void {
    if (verdict !== null && (verdict.tone === 'refused' || this.waiting().length === 0)) {
      this.answer.set(verdict);
    }
  }
}
