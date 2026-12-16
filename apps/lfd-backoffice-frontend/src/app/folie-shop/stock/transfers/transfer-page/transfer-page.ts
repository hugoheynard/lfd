import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import type {
  FolieShopStockLocationView,
  FolieShopTransferScanPhase,
} from '@lfd/backoffice-contracts';
import {
  FoldBackLinkComponent,
  FoldButtonComponent,
  FoldEmptyStateComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
} from 'fold-ng';

import { PermissionsStore } from '../../../../auth/permissions.store';
import { StockLocationsService } from '../../data/stock-locations.service';
import { activeBins, type BinChoice } from '../../data/stock-places';
import type { ScanSession } from '../../scan/data/scan-session';
import { ScanQueueBanner } from '../../scan/scan-queue-banner/scan-queue-banner';
import { TransferDesk } from '../data/transfer-desk';
import { unexpectedIn } from '../data/transfer-rows';
import { TransferArrivalCard } from '../transfer-arrival-card/transfer-arrival-card';
import { TransferExceptionsCard } from '../transfer-exceptions-card/transfer-exceptions-card';
import { TransferLinesCard } from '../transfer-lines-card/transfer-lines-card';
import { TransferOutcomeCard } from '../transfer-outcome-card/transfer-outcome-card';
import { TransferPickingCard } from '../transfer-picking-card/transfer-picking-card';
import { TransferScanCard } from '../transfer-scan-card/transfer-scan-card';
import { TransferStepsCard } from '../transfer-steps-card/transfer-steps-card';
import { TransferSummaryCard } from '../transfer-summary-card/transfer-summary-card';

const PHASES: readonly FolieShopTransferScanPhase[] = ['picking', 'arrival'];

/**
 * **Un transfert** (`documentation/folie-shop/plan-stock.md`, § 5.7, § 6) :
 * ses lignes au brouillon, son prélèvement une fois préparé, son arrivée une
 * fois expédié.
 *
 * À l'ouverture : **2 appels** (le transfert, les emplacements), 1 de plus au
 * brouillon (le stock de l'origine) ou préparé (la liste de prélèvement). Puis
 * 2 par lot de lectures, 3 au prélèvement : l'envoi, et les relectures.
 */
@Component({
  selector: 'app-transfer-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldBackLinkComponent,
    FoldButtonComponent,
    FoldEmptyStateComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
    RouterLink,
    ScanQueueBanner,
    TransferArrivalCard,
    TransferExceptionsCard,
    TransferLinesCard,
    TransferOutcomeCard,
    TransferPickingCard,
    TransferScanCard,
    TransferStepsCard,
    TransferSummaryCard,
  ],
  providers: [TransferDesk],
  templateUrl: './transfer-page.html',
  styleUrl: './transfer-page.scss',
})
export class TransferPage {
  protected readonly desk = inject(TransferDesk);
  private readonly locationsApi = inject(StockLocationsService);
  private readonly permissions = inject(PermissionsStore);

  /** Le segment `:id` de la route. */
  readonly id = input.required<string>();

  protected readonly state = signal<'loading' | 'error' | 'ready'>('loading');
  private readonly locations = signal<readonly FolieShopStockLocationView[]>([]);
  protected readonly title = computed(() => {
    const transfer = this.desk.transfer();
    return transfer === null ? 'Transfert' : `Transfert ${transfer.reference}`;
  });
  protected readonly canWrite = computed(() => this.permissions.can('folie_shop_stock:write'));
  protected readonly running = computed(() =>
    ['draft', 'prepared', 'shipped'].includes(this.desk.transfer()?.status ?? ''),
  );

  /** Les adresses de l'origine ; à défaut, celles que la liste de prélèvement nomme. */
  protected readonly originBins = computed<readonly BinChoice[]>(() => {
    const bins = this.binsOf(this.desk.transfer()?.origin.id);
    if (bins.length > 0) {
      return bins;
    }
    const named = (this.desk.pickingList()?.stops ?? []).flatMap(({ binId, binCode }) =>
      binCode === null ? [] : [[binId, binCode] as const],
    );
    return [...new Map(named)].map(([id, code]) => ({ id, code }));
  });
  protected readonly destinationBins = computed(() =>
    this.binsOf(this.desk.transfer()?.destination.id),
  );
  protected readonly hasExceptions = computed(() => {
    const [transfer, phase] = [this.desk.transfer(), this.desk.phase()];
    return (
      transfer !== null &&
      phase !== null &&
      (transfer.setAside.some((scan) => scan.phase === phase) ||
        unexpectedIn(transfer, phase).length > 0)
    );
  });
  /** Le comptage ouvert, et celui d'une autre étape s'il a laissé des lectures ici. */
  protected readonly queues = computed(() => {
    const sessions = this.desk.sessions();
    const current = this.desk.phase();
    return sessions === null
      ? []
      : PHASES.map((phase) => ({ phase, session: sessions[phase], current: phase === current }))
          .filter(({ session, current: open }) => open || keptIn(session) > 0)
          .map(({ phase, session, current: open }) => ({
            phase,
            session,
            heading: open
              ? null
              : `Lectures ${phase === 'picking' ? 'du prélèvement' : 'de l’arrivée'} restées sur ce poste`,
          }));
  });

  constructor() {
    void this.loadLocations();
    effect(() => {
      const id = this.id();
      untracked(() => void this.load(id));
    });
  }

  async reload(): Promise<void> {
    await this.load(this.id());
  }

  private async load(id: string): Promise<void> {
    this.state.set('loading');
    try {
      await this.desk.open(id);
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  private binsOf(locationId: string | undefined): readonly BinChoice[] {
    const location = this.locations().find(({ id }) => id === locationId);
    return location === undefined ? [] : activeBins(location, this.locations());
  }

  /** Des adresses seulement : sans elles, on compte et on réceptionne quand même. */
  private async loadLocations(): Promise<void> {
    try {
      this.locations.set(await this.locationsApi.list('active'));
    } catch {
      this.locations.set([]);
    }
  }
}

function keptIn(session: ScanSession): number {
  return session.waiting().length + session.others().length;
}
