import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import type {
  FolieEventRefundTrackingView,
  FolieEventSetAsideRefundView,
} from '@lfd/backoffice-contracts';
import { formatCents } from '@lfd/b2b-ui/order';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldFieldComponent,
  FoldFieldListComponent,
  FoldLoadingStateComponent,
  FoldMeterComponent,
} from 'fold-ng';

import { NotifyService } from '../../notify.service';
import { Gesture } from '../data/gesture';
import { startLabel } from '../data/labels';
import { counted } from '../data/refund-labels';
import { RefundsService } from '../data/refunds.service';

type LoadState = 'loading' | 'error' | 'ready';

/**
 * **Le suivi d'une soirée payante annulée** : les commandes traitées sur le
 * total, l'argent demandé et rendu, et les commandes mises de côté, à relancer.
 * Sans annulation payante, la carte n'existe pas.
 */
@Component({
  selector: 'app-fe-refund-tracking-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldFieldComponent,
    FoldFieldListComponent,
    FoldLoadingStateComponent,
    FoldMeterComponent,
  ],
  templateUrl: './refund-tracking-card.html',
  styleUrl: './refund-tracking-card.scss',
})
export class RefundTrackingCard {
  private readonly api = inject(RefundsService);
  private readonly notify = inject(NotifyService);
  protected readonly gesture = new Gesture();

  readonly eventId = input.required<string>();
  /** Change quand de l'argent a bougé ailleurs sur la page. */
  readonly revision = input(0);
  /** Relancer : `folie_event_refunds:write`. */
  readonly canWrite = input(false);
  readonly changed = output();

  protected readonly state = signal<LoadState>('loading');
  protected readonly tracking = signal<FolieEventRefundTrackingView | null>(null);
  /** La commande qu'on relance. */
  protected readonly retrying = signal<string | null>(null);

  /** Rien à montrer : la soirée n'a pas été annulée avec remboursement. */
  protected readonly absent = computed(
    () => this.state() === 'ready' && this.tracking()?.cancellation === null,
  );
  protected readonly total = computed(() => {
    const tracking = this.tracking();
    return tracking === null ? 0 : tracking.treatedPurchases + tracking.remainingPurchases;
  });
  protected readonly summary = computed(() => {
    const cancellation = this.tracking()?.cancellation ?? null;
    return cancellation === null
      ? undefined
      : `Annulation validée le ${startLabel(cancellation.decidedAt)} : ${counted(cancellation.announcedPurchases, 'commande')}, ${formatCents(cancellation.announcedCents)} à rendre.`;
  });
  protected readonly progress = computed(() => {
    const treated = this.tracking()?.treatedPurchases ?? 0;
    return `${treated.toLocaleString('fr-FR')} sur ${counted(this.total(), 'commande')}`;
  });
  protected readonly decided = computed(() => formatCents(this.tracking()?.decidedCents ?? 0));
  protected readonly refunded = computed(() => formatCents(this.tracking()?.refundedCents ?? 0));
  protected readonly lastProgress = computed(() => {
    const at = this.tracking()?.lastProgressAt ?? null;
    return at === null ? null : startLabel(at);
  });
  /** Rien n'est traité, et des commandes attendent leur premier passage. */
  protected readonly starting = computed(() => {
    const tracking = this.tracking();
    return (
      tracking !== null &&
      tracking.treatedPurchases === 0 &&
      tracking.remainingPurchases > tracking.setAside.length
    );
  });

  constructor() {
    effect(() => {
      const id = this.eventId();
      this.revision();
      untracked(() => void this.load(id));
    });
  }

  async load(id = this.eventId()): Promise<void> {
    if (this.tracking() === null) {
      this.state.set('loading');
    }
    try {
      this.tracking.set(await this.api.tracking(id));
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  protected asideLabel({ failures, setAsideAt }: FolieEventSetAsideRefundView): string {
    return `Mise de côté le ${startLabel(setAsideAt)}, après ${counted(failures, 'échec')}.`;
  }

  async retry(purchaseId: string): Promise<void> {
    const cancellation = this.tracking()?.cancellation ?? null;
    if (cancellation === null || !this.canWrite() || this.gesture.busy()) {
      return;
    }
    this.retrying.set(purchaseId);
    const done = await this.gesture.run('La commande n’a pas pu être relancée.', () =>
      this.api.retry(cancellation.id, purchaseId),
    );
    this.retrying.set(null);
    if (done) {
      this.notify.success('Commande relancée : elle repart au prochain passage.');
      this.changed.emit();
    }
  }
}
