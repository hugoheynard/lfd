import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';
import type { FolieShopReceiptView, FolieShopScanCondition } from '@lfd/backoffice-contracts';

import { PermissionsStore } from '../../../../auth/permissions.store';
import { type QueuedReading, SCAN_CODE_MAX_LENGTH } from '../../scan/data/scan-reading';
import type { ScanSession } from '../../scan/data/scan-session';
import { ScanSessions } from '../../scan/data/scan-sessions.service';
import type { ScanVerdict } from '../../scan/data/scan-verdict';
import { conditionOf } from './receipt-rows';
import { verdictAtOnce, verdictOnReturn } from './receipt-verdicts';
import { ReceiptsService } from './receipts.service';

const SESSION_PREFIX = 'receipt:';

/** Le nom de la session de comptage d'une réception, dans la file du poste. */
export function receiptSessionId(receiptId: string): string {
  return `${SESSION_PREFIX}${receiptId}`;
}

/**
 * **La réception ouverte à l'écran** : ce que le serveur dit, et la session de
 * scan de ce poste. Fourni par la page, il se ferme avec elle.
 */
@Injectable()
export class ReceiptDesk {
  private readonly api = inject(ReceiptsService);
  private readonly sessions = inject(ScanSessions);
  private readonly permissions = inject(PermissionsStore);

  private readonly view = signal<FolieShopReceiptView | null>(null);
  private readonly counting = signal<ScanSession | null>(null);
  private readonly answer = signal<ScanVerdict | null>(null);
  private readonly outdated = signal(false);
  /** Envoyées, et pas encore vues dans une relecture. */
  private unseen: readonly QueuedReading[] = [];
  private readonly warned = new Set<string>();
  private reading = 0;
  private opened: string | null = null;

  readonly receipt = this.view.asReadonly();
  readonly session = this.counting.asReadonly();
  readonly verdict = this.answer.asReadonly();
  /** La dernière relecture a échoué : les chiffres datent d'avant. */
  readonly stale = this.outdated.asReadonly();
  readonly waiting = computed(() => this.counting()?.waiting() ?? []);

  /** Pourquoi un geste qui dépend du compté doit attendre ; `null` : rien ne l'empêche. */
  readonly holdsBack = computed<string | null>(() => {
    const session = this.counting();
    if (session === null) {
      return 'Les lectures gardées sur ce poste se relisent.';
    }
    return (
      session.holdsBack() ??
      (this.outdated() ? 'Les chiffres affichés ne sont plus à jour : actualisez-les.' : null)
    );
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.opened = null;
      this.counting()?.close();
    });
  }

  /** @throws ce que l'API a refusé : la page montre l'échec. */
  async open(id: string): Promise<void> {
    this.opened = id;
    this.counting()?.close();
    this.counting.set(null);
    this.view.set(null);
    this.answer.set(null);
    this.unseen = [];
    this.warned.clear();
    const receipt = await this.api.one(id);
    if (this.opened !== id) {
      return;
    }
    this.view.set(receipt);
    this.outdated.set(false);
    if (!this.permissions.can('folie_shop_stock:write')) {
      // Qui ne fait que lire n'envoie rien : la file reste à qui a compté.
      return;
    }
    const me = this.permissions.identity();
    const session = await this.sessions.open({
      sessionId: receiptSessionId(id),
      user: {
        id: me?.id ?? '',
        name: me === null ? 'Personne inconnue' : `${me.firstName} ${me.lastName}`.trim(),
      },
      send: (readings) =>
        this.api.sendScans(id, {
          scans: readings.map((reading) => ({
            scanId: reading.scanId,
            code: reading.code,
            condition: conditionOf(reading),
          })),
        }),
      sent: (readings) => void this.hasSent(readings),
    });
    if (this.opened === id) {
      this.counting.set(session);
    } else {
      session.close();
    }
  }

  async scan(code: string, condition: FolieShopScanCondition): Promise<void> {
    const session = this.counting();
    if (session === null) {
      this.answer.set({
        tone: 'refused',
        message: `Le comptage n’est pas encore prêt. Scannez à nouveau ${code}.`,
      });
      return;
    }
    const outcome = await session.record(code, { condition });
    if (outcome !== 'kept') {
      this.answer.set({
        tone: 'refused',
        message:
          outcome === 'too_long'
            ? `Ce code dépasse ${String(SCAN_CODE_MAX_LENGTH)} caractères : il n’est pas compté. Comptez la pièce à la main.`
            : `Ce poste n’a pas pu garder la lecture de ${code} : elle n’est pas comptée. Scannez à nouveau, ou rechargez la page.`,
      });
      return;
    }
    const receipt = this.view();
    if (receipt !== null) {
      const verdict = verdictAtOnce(code, condition, receipt, session.waiting());
      if (verdict.tone === 'refused') {
        this.warned.add(code);
      }
      this.answer.set(verdict);
    }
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
    try {
      const after = await this.api.one(id);
      if (reading !== this.reading || this.opened !== id) {
        return;
      }
      this.view.set(after);
      this.outdated.set(false);
      this.unseen = this.unseen.filter((candidate) => !sent.includes(candidate));
      this.say(sent.length === 0 ? null : verdictOnReturn(before, after, sent, this.warned));
    } catch {
      if (reading === this.reading && this.opened === id) {
        this.outdated.set(true);
      }
    }
  }

  private hasSent(readings: readonly QueuedReading[]): Promise<void> {
    this.unseen = [...this.unseen, ...readings];
    return this.refresh();
  }

  /** Une précision ne recouvre pas la réponse à une lecture plus récente. */
  private say(verdict: ScanVerdict | null): void {
    if (verdict !== null && (verdict.tone === 'refused' || this.waiting().length === 0)) {
      this.answer.set(verdict);
    }
  }
}
