import { booleanAttribute, Component, computed, input } from '@angular/core';
import type {
  FolieEventPublicEventSummaryView,
  FolieEventTeaserSaleView,
} from '@lfd/folie-event-contracts';
import { MediaWidthPipe } from '@lfd/front-ops/media-width';
import { FoldButtonComponent, FoldTicketArtDirective, FoldTicketComponent } from 'fold-ng';

import { formatPoster, formatPrice } from '../../shared/format';

/**
 * **Une soirée, en billet.** L'affiche et la date sont dans le HTML ; le prix
 * arrive ensuite, à sa place réservée. Le lien charge une page entière : c'est
 * le serveur qui lit la soirée.
 */
@Component({
  selector: 'app-event-ticket',
  imports: [FoldButtonComponent, FoldTicketArtDirective, FoldTicketComponent, MediaWidthPipe],
  templateUrl: './event-ticket.html',
  styleUrl: './event-ticket.scss',
  host: { '[class.leading]': 'leading()' },
})
export class EventTicket {
  readonly event = input.required<FolieEventPublicEventSummaryView>();
  /** `null` : pas encore lue, ou illisible ; la carte reste utile sans elle. */
  readonly sale = input<FolieEventTeaserSaleView | null>(null);
  /** La prochaine : en grand, et titre de la page. */
  readonly leading = input(false, { transform: booleanAttribute });

  protected readonly when = computed(() => formatPoster(this.event().startsAt));
  protected readonly place = computed(() => {
    const { venue } = this.event();
    return venue === null ? null : `${venue.name}, ${venue.city}`;
  });
  protected readonly price = computed(() => {
    const cents = this.sale()?.fromPriceCents ?? null;
    return cents === null ? null : formatPrice(cents);
  });
  protected readonly status = computed(() => {
    switch (this.sale()?.state) {
      case 'sold_out':
        return 'Complet';
      case 'closed':
        return 'Pas en vente';
      default:
        return null;
    }
  });
  protected readonly action = computed(() =>
    this.sale()?.state === 'open' ? 'Prendre ma place' : 'Voir la soirée',
  );
}
