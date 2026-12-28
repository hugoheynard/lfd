import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  type OnInit,
  signal,
  untracked,
} from '@angular/core';
import type {
  FolieEventRefundPreviewTicketView,
  FolieEventRefundPreviewView,
} from '@lfd/backoffice-contracts';
import { formatCents } from '@lfd/b2b-ui/order';
import { httpErrorMessage } from '@lfd/endpoints';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCheckboxComponent,
  FoldEmptyStateComponent,
  FoldFieldsetComponent,
  FoldLoadingStateComponent,
  FoldPanelBodyComponent,
  type FoldPanelDefaults,
  FoldPanelFooterComponent,
  FoldPanelHeaderComponent,
  FoldPanelRef,
} from 'fold-ng';

import { NotifyService } from '../../notify.service';
import { GestureIntents, sentOnce } from '../../shared/gesture-intents';
import { Gesture } from '../data/gesture';
import { startLabel } from '../data/labels';
import { REFUND_BLOCK_LABELS } from '../data/refund-labels';
import { RefundsService } from '../data/refunds.service';
import { ServedAmount } from '../data/served-amount';

export interface RefundPurchasePanelData {
  readonly purchaseId: string;
  /** Rappelé dans l'en-tête, avant même que l'aperçu soit lu. */
  readonly buyerName: string;
}

type LoadState = 'loading' | 'error' | 'ready';

/** Un billet de la commande, prêt à cocher. */
export interface RefundTicketRow {
  readonly id: string;
  readonly label: string;
  readonly hint: string | undefined;
  readonly blocked: boolean;
}

/**
 * **Rembourser une commande** : les billets se cochent un à un, aucun d'office ;
 * une commande payée sans place se rend entière. L'argent ne part qu'une fois :
 * la clé d'intention suit la commande et la sélection. Ferme sur `true`.
 */
@Component({
  selector: 'app-fe-refund-purchase-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCheckboxComponent,
    FoldEmptyStateComponent,
    FoldFieldsetComponent,
    FoldLoadingStateComponent,
    FoldPanelBodyComponent,
    FoldPanelFooterComponent,
    FoldPanelHeaderComponent,
  ],
  templateUrl: './refund-purchase-panel.html',
  styleUrl: './refund-purchase-panel.scss',
})
export class RefundPurchasePanel implements OnInit {
  static readonly foldPanel: FoldPanelDefaults = { side: 'auto', width: 'md' };

  private readonly api = inject(RefundsService);
  private readonly notify = inject(NotifyService);
  private readonly ref = inject<FoldPanelRef<true>>(FoldPanelRef);
  private readonly intents = new GestureIntents();
  protected readonly gesture = new Gesture();

  readonly data = input.required<RefundPurchasePanelData>();

  protected readonly state = signal<LoadState>('loading');
  protected readonly loadError = signal('');
  protected readonly preview = signal<FolieEventRefundPreviewView | null>(null);
  private readonly selected = signal<ReadonlySet<string>>(new Set());

  readonly rows = computed((): readonly RefundTicketRow[] =>
    (this.preview()?.tickets ?? []).map(rowOf),
  );
  /** Les billets cochés qui se rendent encore, d'après le dernier aperçu lu. */
  private readonly chosen = computed(() =>
    (this.preview()?.tickets ?? []).filter(
      ({ id, block }) => block === null && this.selected().has(id),
    ),
  );
  /** La commande a quelque chose à rendre par ce geste. */
  protected readonly offered = computed(() => {
    const preview = this.preview();
    return (
      this.state() === 'ready' &&
      preview !== null &&
      preview.refundable &&
      (preview.rendersRemainder || preview.tickets.some(({ block }) => block === null))
    );
  });
  protected readonly total = new ServedAmount();
  /** Ce qui partira, en centimes ; `null` tant que rien n'est choisi, ou pas encore calculé. */
  readonly amountCents = computed((): number | null => {
    const preview = this.preview();
    if (preview === null) {
      return null;
    }
    if (preview.rendersRemainder) {
      return preview.totalCents;
    }
    return this.chosen().length === 0 ? null : this.total.cents();
  });
  protected readonly amount = computed(() => {
    const cents = this.amountCents();
    return cents === null ? null : formatCents(cents);
  });
  readonly canSubmit = computed(
    () => this.offered() && this.amountCents() !== null && !this.gesture.busy(),
  );
  protected readonly totalLine = computed(() => {
    if (this.chosen().length === 0) {
      return 'Aucun billet coché.';
    }
    const amount = this.amount();
    return amount === null ? 'Calcul du total…' : `Total : ${amount}`;
  });
  /** Pourquoi il n'y a pas de bouton. */
  protected readonly nothing = computed(() => {
    const preview = this.preview();
    if (preview === null || this.offered()) {
      return null;
    }
    return preview.refundable
      ? 'Aucun billet de cette commande ne se rembourse plus.'
      : closedReason(preview);
  });

  constructor() {
    effect(() => {
      const ids = this.chosen().map(({ id }) => id);
      untracked(() => void this.readTotal(ids));
    });
  }

  /** Le total des billets cochés, tel que le serveur le rendrait. */
  protected readTotal(ids = this.chosen().map(({ id }) => id)): Promise<void> {
    const { purchaseId } = this.data();
    return this.total.follow(ids.length === 0 ? null : () => this.api.refundTotal(purchaseId, ids));
  }

  ngOnInit(): void {
    void this.load();
  }

  /** Relit l'aperçu ; les cases déjà cochées restent, sauf celles qui ne se rendent plus. */
  async load(): Promise<void> {
    if (this.preview() === null) {
      this.state.set('loading');
    }
    try {
      this.preview.set(await this.api.refundPreview(this.data().purchaseId));
      this.state.set('ready');
    } catch (error) {
      this.loadError.set(httpErrorMessage(error, 'Le serveur n’a pas répondu.'));
      this.state.set('error');
    }
  }

  protected isChosen(id: string): boolean {
    return this.selected().has(id);
  }

  toggle(id: string, checked: boolean): void {
    this.selected.update((held) => {
      const next = new Set(held);
      if (checked) {
        next.add(id);
      } else {
        next.delete(id);
      }
      return next;
    });
  }

  protected close(): void {
    this.ref.close();
  }

  async submit(): Promise<void> {
    if (!this.canSubmit()) {
      return;
    }
    const { purchaseId } = this.data();
    const amount = this.amount();
    // Triés : la même sélection, cochée dans un autre ordre, est la même intention.
    const ticketIds = this.preview()?.rendersRemainder
      ? []
      : this.chosen()
          .map(({ id }) => id)
          .sort();
    const done = await this.gesture.run('La commande n’a pas pu être remboursée.', () =>
      sentOnce(this.intents, JSON.stringify([purchaseId, ticketIds]), (key) =>
        this.api.refund(purchaseId, ticketIds, key),
      ),
    );
    if (done) {
      this.notify.success(`Remboursement de ${amount} demandé.`);
      this.ref.close(true);
    }
  }
}

function rowOf(ticket: FolieEventRefundPreviewTicketView): RefundTicketRow {
  const { id, code, ticketTypeName, startsAt, priceCents, block, pendingWish, state } = ticket;
  const notes = [
    ...(block === null ? [] : [REFUND_BLOCK_LABELS[block]]),
    ...(block === null && state === 'cancelled' ? ['Déjà annulé, l’argent a été gardé.'] : []),
    ...(pendingWish ? ['L’acheteur a demandé son remboursement.'] : []),
  ];
  return {
    id,
    label: `${code} · ${ticketTypeName} · ${startLabel(startsAt)} · ${formatCents(priceCents)}`,
    hint: notes.length === 0 ? undefined : notes.join(' '),
    blocked: block !== null,
  };
}

function closedReason({ state }: FolieEventRefundPreviewView): string {
  switch (state) {
    case 'open':
      return 'Cette commande n’est pas encore payée : il n’y a rien à rembourser.';
    case 'refunded':
      return 'Cette commande est déjà remboursée.';
    case 'refunded_by_hand':
      return 'Cette commande a déjà été remboursée à la main.';
    default:
      return 'Le remboursement de toute la commande est déjà demandé.';
  }
}
