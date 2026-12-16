import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';
import type {
  FolieShopStockCountView,
  RecordFolieShopStockCountScansPayload,
} from '@lfd/backoffice-contracts';

import { PermissionsStore } from '../../../../auth/permissions.store';
import { skuFrom } from '../../data/article-name';
import type { BinChoice } from '../../data/stock-places';
import { type QueuedReading, readingAge, SCAN_CODE_MAX_LENGTH } from '../../scan/data/scan-reading';
import type { ScanSession } from '../../scan/data/scan-session';
import { ScanSessions } from '../../scan/data/scan-sessions.service';
import type { ScanVerdict } from '../../scan/data/scan-verdict';
import { binOf } from './count-rows';
import { outOfScope, verdictAtOnce, verdictOnReturn } from './count-verdicts';
import { StockCountsService } from './stock-counts.service';

/** Le nom de la session de comptage d'un inventaire, dans la file du poste. */
export function countSessionId(countId: string): string {
  return `count:${countId}`;
}

function scansOf(
  readings: readonly QueuedReading[],
  now: number,
): RecordFolieShopStockCountScansPayload['scans'] {
  return readings.map((reading) => {
    const ageSeconds = readingAge(reading, now);
    return {
      scanId: reading.scanId,
      binId: binOf(reading),
      code: reading.code,
      ...(ageSeconds === null ? {} : { ageSeconds }),
    };
  });
}

/**
 * **L'inventaire ouvert à l'écran** : ce que le serveur dit, et la session de
 * scan de ce poste. Fourni par la page, il se ferme avec elle.
 */
@Injectable()
export class CountDesk {
  private readonly api = inject(StockCountsService);
  private readonly queues = inject(ScanSessions);
  private readonly permissions = inject(PermissionsStore);

  private readonly view = signal<FolieShopStockCountView | null>(null);
  private readonly counting = signal<ScanSession | null>(null);
  private readonly answer = signal<ScanVerdict | null>(null);
  private readonly outdated = signal(false);
  /** Envoyées, et pas encore vues dans une relecture. */
  private unseen: readonly QueuedReading[] = [];
  private readonly warned = new Set<string>();
  private reading = 0;
  private opened: string | null = null;

  readonly count = this.view.asReadonly();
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
    const count = await this.api.one(id);
    if (this.opened !== id) {
      return;
    }
    this.view.set(count);
    this.outdated.set(false);
    const me = this.permissions.identity();
    if (me === null || !this.permissions.can('folie_shop_stock:write')) {
      // Qui ne fait que lire n'envoie rien : la file reste à qui a compté.
      return;
    }
    const session = await this.queues.open({
      sessionId: countSessionId(id),
      user: { id: me.id, name: `${me.firstName} ${me.lastName}`.trim() },
      send: (readings) =>
        // L'ancienneté se calcule à l'envoi : un lot renvoyé plus tard a vieilli.
        this.api.sendScans(id, { scans: scansOf(readings, Date.now()) }),
      sent: (readings) => {
        this.unseen = [...this.unseen, ...readings];
        void this.refresh();
      },
    });
    if (this.opened === id) {
      this.counting.set(session);
    } else {
      session.close();
    }
  }

  async scan(code: string, bin: BinChoice): Promise<void> {
    const session = this.counting();
    const count = this.view();
    if (session === null || count === null) {
      this.refuse(`Le comptage n’est pas encore prêt. Scannez à nouveau ${code}.`);
      return;
    }
    const stranger = outOfScope(code, count);
    if (stranger !== null) {
      this.refuse(
        `${stranger} n’est pas compté : cet inventaire porte sur une liste d’articles. Ouvrez-en un autre pour cette pièce.`,
      );
      return;
    }
    // Une référence tapée en minuscules part comme le catalogue l'écrit.
    const read = skuFrom(code) ?? code;
    const outcome = await session.record(read, { binId: bin.id });
    if (outcome !== 'kept') {
      this.refuse(
        outcome === 'too_long'
          ? `Ce code dépasse ${String(SCAN_CODE_MAX_LENGTH)} caractères : il n’est pas compté. Comptez la pièce à la main.`
          : `Ce poste n’a pas pu garder la lecture de ${code} : elle n’est pas comptée. Scannez à nouveau, ou rechargez la page.`,
      );
      return;
    }
    const verdict = verdictAtOnce(read, bin, this.view() ?? count, session.waiting());
    if (verdict.tone === 'refused') {
      this.warned.add(read);
    }
    this.answer.set(verdict);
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
    try {
      const after = await this.api.one(id);
      if (reading !== this.reading || this.opened !== id) {
        return;
      }
      this.view.set(after);
      this.outdated.set(false);
      this.unseen = this.unseen.filter((candidate) => !sent.includes(candidate));
      if (after.status !== before.status) {
        this.answer.set(null);
        this.warned.clear();
        // Refusées dans l'état d'avant, des lectures peuvent passer dans celui-ci.
        void this.counting()?.retry();
      } else if (sent.length > 0) {
        this.precise(verdictOnReturn(before, after, sent, this.warned));
      }
    } catch {
      if (reading === this.reading && this.opened === id) {
        this.outdated.set(true);
      }
    }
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
