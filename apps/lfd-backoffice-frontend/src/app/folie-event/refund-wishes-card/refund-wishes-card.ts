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
import type { FolieEventRefundWishView } from '@lfd/backoffice-contracts';
import { formatCents } from '@lfd/b2b-ui/order';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldCheckboxComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldInlineConfirmComponent,
  FoldLoadingStateComponent,
} from 'fold-ng';

import { NotifyService } from '../../notify.service';
import { GestureIntents, sentOnce } from '../../shared/gesture-intents';
import { Gesture } from '../data/gesture';
import { startLabel } from '../data/labels';
import { counted, WISH_LAPSE_LABELS } from '../data/refund-labels';
import { MAX_WISHES_PER_LOT, RefundsService } from '../data/refunds.service';
import { ServedAmount } from '../data/served-amount';

type LoadState = 'loading' | 'error' | 'ready';

/** Une demande, prête à cocher. */
export interface WishRow {
  readonly id: string;
  readonly label: string;
  readonly hint: string;
}

/**
 * **Les demandes des acheteurs**, cochées puis validées ensemble. Une demande
 * qui tomberait le dit, et ne compte pas dans l'argent rendu. Le lot part sous
 * une clé d'intention, celle de sa sélection.
 */
@Component({
  selector: 'app-fe-refund-wishes-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldCheckboxComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldInlineConfirmComponent,
    FoldLoadingStateComponent,
  ],
  templateUrl: './refund-wishes-card.html',
  styleUrl: './refund-wishes-card.scss',
})
export class RefundWishesCard {
  private readonly api = inject(RefundsService);
  private readonly notify = inject(NotifyService);
  private readonly intents = new GestureIntents();
  protected readonly gesture = new Gesture();
  protected readonly max = MAX_WISHES_PER_LOT;

  readonly eventId = input.required<string>();
  /** Change quand de l'argent a bougé ailleurs sur la page. */
  readonly revision = input(0);
  /** Valider : `folie_event_refunds:write`. */
  readonly canWrite = input(false);
  readonly changed = output();

  protected readonly state = signal<LoadState>('loading');
  private readonly wishes = signal<readonly FolieEventRefundWishView[] | null>(null);
  private readonly selected = signal<ReadonlySet<string>>(new Set());

  readonly rows = computed((): readonly WishRow[] => (this.wishes() ?? []).map(rowOf));
  /** Les demandes cochées qui attendent encore, d'après la dernière lecture. */
  readonly chosen = computed(() =>
    (this.wishes() ?? []).filter(({ id }) => this.selected().has(id)),
  );
  protected readonly overflowing = computed(() => this.rows().length > MAX_WISHES_PER_LOT);
  protected readonly tooMany = computed(() => this.chosen().length > MAX_WISHES_PER_LOT);
  protected readonly allChosen = computed(
    () => this.chosen().length === Math.min(this.rows().length, MAX_WISHES_PER_LOT),
  );
  protected readonly allLabel = computed(() =>
    this.overflowing() ? `Cocher les ${MAX_WISHES_PER_LOT} premières` : 'Tout cocher',
  );
  /** L'argent qui partira : les demandes qui tomberaient n'en rendent pas. */
  protected readonly total = new ServedAmount();
  readonly amountCents = this.total.cents;
  protected readonly summary = computed(() => {
    const chosen = this.chosen();
    if (chosen.length === 0) {
      return 'Aucune demande cochée.';
    }
    if (this.tooMany()) {
      return `${chosen.length} demandes cochées : c’est trop pour une validation.`;
    }
    const lapsing = chosen.filter(({ willLapse }) => willLapse !== null).length;
    const lapse =
      lapsing === 0 ? '' : `, dont ${lapsing.toLocaleString('fr-FR')} sans argent rendu`;
    const amount = this.amountCents();
    const money = amount === null ? 'calcul du total…' : `${formatCents(amount)} à rendre.`;
    return `${counted(chosen.length, 'demande')}${lapse} : ${money}`;
  });
  readonly canSubmit = computed(
    () =>
      this.canWrite() &&
      this.chosen().length > 0 &&
      !this.tooMany() &&
      this.amountCents() !== null &&
      !this.gesture.busy(),
  );

  constructor() {
    effect(() => {
      const id = this.eventId();
      this.revision();
      untracked(() => void this.load(id));
    });
    effect(() => {
      const ids = this.tooMany() ? [] : this.chosen().map(({ id }) => id);
      untracked(() => void this.readTotal(ids));
    });
  }

  /** Ce que les demandes cochées rendraient, tel que le serveur le calcule. */
  protected readTotal(ids = this.chosen().map(({ id }) => id)): Promise<void> {
    const eventId = this.eventId();
    return this.total.follow(ids.length === 0 ? null : () => this.api.wishesTotal(eventId, ids));
  }

  async load(id = this.eventId()): Promise<void> {
    if (this.wishes() === null) {
      this.state.set('loading');
    }
    try {
      this.wishes.set(await this.api.wishes(id));
      this.state.set('ready');
    } catch {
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

  /** Au-delà d'un lot, les premières de la liste seulement. */
  toggleAll(checked: boolean): void {
    this.selected.set(
      new Set(
        checked
          ? this.rows()
              .slice(0, MAX_WISHES_PER_LOT)
              .map(({ id }) => id)
          : [],
      ),
    );
  }

  async validate(): Promise<void> {
    if (!this.canSubmit()) {
      return;
    }
    // Triés : le même lot, coché dans un autre ordre, est la même intention.
    const wishIds = this.chosen()
      .map(({ id }) => id)
      .sort();
    const done = await this.gesture.run('Les demandes n’ont pas pu être validées.', () =>
      sentOnce(this.intents, JSON.stringify(wishIds), (key) =>
        this.api.validateWishes(wishIds, key),
      ),
    );
    if (done) {
      this.notify.success(
        wishIds.length === 1 ? 'Demande validée.' : `${wishIds.length} demandes validées.`,
      );
      this.selected.set(new Set());
      this.changed.emit();
    }
  }
}

function rowOf(wish: FolieEventRefundWishView): WishRow {
  const { id, buyerName, ticketCode, ticketTypeName, startsAt, priceCents, willLapse } = wish;
  const asked = `Demandé le ${startLabel(wish.requestedAt)}.`;
  return {
    id,
    label: `${buyerName} · ${ticketCode} · ${ticketTypeName} · ${startLabel(startsAt)} · ${formatCents(priceCents)}`,
    hint:
      willLapse === null
        ? asked
        : `${asked} Validée, elle tombera sans argent rendu : ${WISH_LAPSE_LABELS[willLapse]}.`,
  };
}
