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
import type { FolieEventRefundDueView } from '@lfd/backoffice-contracts';
import { formatCents } from '@lfd/b2b-ui/order';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldInlineConfirmComponent,
  FoldLoadingStateComponent,
  FoldPanelHostService,
} from 'fold-ng';

import { NotifyService } from '../../notify.service';
import { Gesture } from '../data/gesture';
import { startLabel } from '../data/labels';
import { counted } from '../data/refund-labels';
import { RefundsService } from '../data/refunds.service';
import {
  RefundPurchasePanel,
  type RefundPurchasePanelData,
} from '../refund-purchase-panel/refund-purchase-panel';

type LoadState = 'loading' | 'error' | 'ready';

/** Une commande à rembourser, prête à lire. */
export interface DueRow {
  /** Un vendeur a une ligne par billet revendu. */
  readonly key: string;
  readonly due: FolieEventRefundDueView;
  readonly subtitle: string;
  readonly reason: string;
  readonly confirmation: string;
}

/**
 * **À rembourser** : les commandes payées sans place, ou dont un billet payé a
 * été annulé l'argent gardé, et les vendeurs de billets revendus que la revente n'a
 * pas encore remboursés. La liste montre des noms et des e-mails : elle
 * demande le droit des inscrits, et le dit quand il manque.
 */
@Component({
  selector: 'app-fe-refunds-due-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldInlineConfirmComponent,
    FoldLoadingStateComponent,
  ],
  templateUrl: './refunds-due-card.html',
  styleUrl: './refunds-due-card.scss',
})
export class RefundsDueCard {
  private readonly api = inject(RefundsService);
  private readonly notify = inject(NotifyService);
  private readonly panels = inject(FoldPanelHostService);
  protected readonly gesture = new Gesture();

  readonly eventId = input.required<string>();
  /** Change quand de l'argent a bougé ailleurs sur la page. */
  readonly revision = input(0);
  /** Lire la liste : `folie_event_guests:read`. */
  readonly canRead = input(false);
  /** Rembourser : `folie_event_refunds:write`. */
  readonly canRefund = input(false);
  /** Dire « déjà remboursé à la main » : `folie_event_guests:write`. */
  readonly canMark = input(false);
  readonly changed = output();

  protected readonly state = signal<LoadState>('loading');
  private readonly dues = signal<readonly FolieEventRefundDueView[] | null>(null);
  /** La commande qu'on marque. */
  protected readonly marking = signal<string | null>(null);
  /** L'annonce qu'on relance. */
  protected readonly retrying = signal<string | null>(null);

  readonly rows = computed((): readonly DueRow[] => (this.dues() ?? []).map(rowOf));

  constructor() {
    effect(() => {
      const id = this.eventId();
      this.revision();
      if (this.canRead()) {
        untracked(() => void this.load(id));
      }
    });
  }

  async load(id = this.eventId()): Promise<void> {
    if (this.dues() === null) {
      this.state.set('loading');
    }
    try {
      this.dues.set(await this.api.due(id));
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  async refund({ purchaseId, name }: FolieEventRefundDueView): Promise<void> {
    const { closed } = this.panels.open<RefundPurchasePanelData, true>(RefundPurchasePanel, {
      data: { purchaseId, buyerName: name },
    });
    if ((await closed) === true) {
      this.changed.emit();
    }
  }

  /** Le vendeur d'un billet revendu : la revente n'a pas pu le rembourser seule. */
  async retryResale({ resaleListingId, name }: FolieEventRefundDueView): Promise<void> {
    if (!this.canRefund() || this.gesture.busy() || resaleListingId === null) {
      return;
    }
    this.retrying.set(resaleListingId);
    const done = await this.gesture.run(`${name} n’a pas pu être remboursé.`, () =>
      this.api.retryResale(resaleListingId),
    );
    this.retrying.set(null);
    if (done) {
      this.notify.success(`Remboursement de ${name} relancé.`);
      this.changed.emit();
    }
  }

  async markByHand({ purchaseId, name }: FolieEventRefundDueView): Promise<void> {
    if (!this.canMark() || this.gesture.busy()) {
      return;
    }
    this.marking.set(purchaseId);
    const done = await this.gesture.run(
      `La commande de ${name} n’a pas pu être marquée comme remboursée.`,
      () => this.api.refundedByHand(purchaseId),
    );
    this.marking.set(null);
    if (done) {
      this.notify.success(`Commande de ${name} marquée comme remboursée à la main.`);
      this.changed.emit();
    }
  }
}

function rowOf(due: FolieEventRefundDueView): DueRow {
  const { email, totalCents, dueCents, paidAt, cardAccount, cancelledTickets, overbooked } = due;
  const reason = {
    unfulfilled: 'Payée sans place : aucun billet n’a été donné.',
    tickets_cancelled: `${counted(cancelledTickets, 'billet payé annulé', 'billets payés annulés')}, l’argent a été gardé.`,
    resold:
      'Billet revendu à un autre client : le vendeur attend son argent. Le remboursement part seul en quelques minutes ; relancez-le s’il reste ici.',
  }[due.reason];
  return {
    key: `${due.purchaseId}:${due.resaleListingId ?? ''}`,
    due,
    subtitle: `${formatCents(dueCents)} à rendre · ${email} · Payé ${formatCents(totalCents)} le ${startLabel(paidAt)}`,
    reason: overbooked ? `${reason} Vendue au-delà des places.` : reason,
    confirmation: `Seulement si vous avez déjà rendu l’argent chez le prestataire, sur le compte ${cardAccount}. Rien ne part d’ici, et la commande ne pourra plus être remboursée depuis cet écran.`,
  };
}
