import { httpResource } from '@angular/common/http';
import { afterNextRender, Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import type {
  FolieEventPublicEventView,
  FolieEventSelectionView,
} from '@lfd/folie-event-contracts';
import { FoldButtonComponent, FoldCalloutComponent, FoldLoadingStateComponent } from 'fold-ng';

import { PUBLIC_API } from '../shared/public-api';
import type { CardSent } from '../shared/purchase/card-desk';
import { KeptSelections } from '../shared/purchase/kept-selections';
import { PurchaseApi, type SelectionKey } from '../shared/purchase/purchase-api';
import { refusalOf } from '../shared/refusal';
import { CardStep } from './card-step/card-step';
import { Countdown } from './countdown/countdown';
import { ReviewStep } from './review-step/review-step';

/** Relire vite d'abord, puis moins : la banque répond en général en quelques secondes. */
const FIRST_DELAY_MS = 5_000;
const NEXT_DELAY_MS = 10_000;
/** Au-delà, on dit que les billets viendront par e-mail, et on continue de relire. */
const PATIENCE_MS = 120_000;

/** Ce que la page montre, l'argent d'abord. */
type Screen =
  | 'loading'
  | 'nothing'
  | 'unreadable'
  | 'review'
  | 'card'
  | 'waiting'
  | 'paid'
  | 'without_tickets'
  | 'refunded'
  | 'expired';

/**
 * **Payer sa sélection** (`/achat#<soirée>`). « Payé » se lit sur l'API, jamais
 * sur la carte ; et l'argent se lit avant l'état : une sélection échue peut
 * avoir été débitée. « Recommencer » n'apparaît que si rien ne l'a été.
 *
 * Les liens qui en sortent chargent une page entière : la politique de sécurité
 * de celle-ci admet le prestataire de carte, celle des autres non.
 */
@Component({
  selector: 'app-checkout-page',
  imports: [
    CardStep,
    Countdown,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldLoadingStateComponent,
    ReviewStep,
  ],
  templateUrl: './checkout-page.html',
  styleUrl: './checkout-page.scss',
})
export class CheckoutPage {
  private readonly api = inject(PurchaseApi);
  private readonly kept = inject(KeptSelections);
  private readonly route = inject(ActivatedRoute);

  /** La soirée, dans le fragment : la page rendue est la même pour tous. */
  protected readonly slug = signal<string | null>(null);
  protected readonly key = signal<SelectionKey | null>(null);
  protected readonly selection = signal<FolieEventSelectionView | null>(null);
  protected readonly failure = signal<string | null>(null);
  private readonly started = signal(false);
  /** La carte est partie : elle ne se remontre plus, quoi que dise une relecture. */
  protected readonly sent = signal<CardSent | null>(null);
  protected readonly long = signal(false);

  private readonly page = httpResource<FolieEventPublicEventView>(() => {
    const slug = this.slug();
    return slug === null ? undefined : `${PUBLIC_API}/events/${encodeURIComponent(slug)}`;
  });
  protected readonly event = computed(() => (this.page.hasValue() ? this.page.value() : null));
  protected readonly back = computed(() => {
    const slug = this.slug();
    return slug === null ? '/' : `/evenements/${slug}`;
  });

  protected readonly screen = computed<Screen>(() => {
    if (!this.started()) {
      return 'loading';
    }
    if (this.key() === null) {
      return 'nothing';
    }
    const selection = this.selection();
    if (selection === null) {
      return this.failure() === null ? 'loading' : 'unreadable';
    }
    return screenOf(selection, this.sent());
  });
  /** Le temps qui reste, tant qu'il y a quelque chose à faire avant la fin. */
  protected readonly holding = computed(() => {
    const selection = this.selection();
    const screen = this.screen();
    if (selection === null || this.key() === null || (screen !== 'review' && screen !== 'card')) {
      return null;
    }
    const until = selection.payingUntil ?? selection.expiresAt;
    return until === null ? null : { from: selection.readAt, until };
  });

  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.timer));
    afterNextRender(() => {
      const slug = this.route.snapshot.fragment?.trim() ?? '';
      const kept = slug === '' ? null : this.kept.get(slug);
      this.slug.set(slug === '' ? null : slug);
      this.key.set(kept === null || kept.id === null ? null : { id: kept.id, secret: kept.secret });
      this.started.set(true);
      void this.reload();
    });
  }

  protected async reload(): Promise<void> {
    const key = this.key();
    if (key === null) {
      return;
    }
    try {
      this.selection.set(await this.api.read(key));
      this.failure.set(null);
    } catch (error) {
      this.failure.set(refusalOf(error));
    }
  }

  protected cardSent(progress: CardSent): void {
    this.sent.set(progress);
    const since = performance.now();
    const again = (delay: number) => {
      this.timer = setTimeout(async () => {
        await this.reload();
        this.long.set(performance.now() - since > PATIENCE_MS);
        if (this.screen() === 'waiting') {
          again(NEXT_DELAY_MS);
        }
      }, delay);
    };
    void this.reload().then(() => {
      if (this.screen() === 'waiting') {
        again(FIRST_DELAY_MS);
      }
    });
  }
}

function screenOf({ payment, state }: FolieEventSelectionView, sent: CardSent | null): Screen {
  switch (payment) {
    case 'paid':
      return 'paid';
    case 'without_tickets':
      return 'without_tickets';
    case 'refunded':
      return 'refunded';
    case 'engaged':
      return sent === null ? 'card' : 'waiting';
    case 'none':
      if (state === 'open') {
        return 'review';
      }
      // Le prestataire dit « encaissé » : ne jamais dire « rien n'a été débité ». Sinon l'API
      // fait foi — elle annule le paiement avant de déclarer la sélection échue.
      return sent === 'sent' ? 'waiting' : 'expired';
  }
}
