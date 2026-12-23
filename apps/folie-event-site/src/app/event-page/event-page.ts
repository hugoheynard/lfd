import type { FolieEventLiveSaleView } from '@lfd/folie-event-contracts';
import { httpResource } from '@angular/common/http';
import { afterNextRender, Component, computed, input, signal } from '@angular/core';
import {
  FoldBadgeComponent,
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
} from 'fold-ng';

import { MissingPage } from '../missing-page/missing-page';
import type { EventReading } from '../event.views';
import { formatHour, formatNight, formatPrice } from './event-format';

/**
 * La page d'une soirée. Le serveur rend l'affiche, la date, le lieu et le nom
 * des tarifs ; **le prix et les places se lisent dans le navigateur**, une fois
 * la page affichée, dans un emplacement de taille réservée.
 */
@Component({
  selector: 'app-event-page',
  imports: [
    FoldBadgeComponent,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    MissingPage,
  ],
  templateUrl: './event-page.html',
  styleUrl: './event-page.scss',
})
export class EventPage {
  /** Posée par le résolveur de la route. */
  readonly event = input.required<EventReading>();

  protected readonly found = computed(() => {
    const reading = this.event();
    return reading.kind === 'found' ? reading.event : null;
  });

  /** Faux au serveur et pendant l'hydratation : le HTML gardé n'a ni prix ni places. */
  private readonly inBrowser = signal(false);

  private readonly sale = httpResource<FolieEventLiveSaleView>(() => {
    const event = this.found();
    return this.inBrowser() && event !== null
      ? `/api/lfd/folie-event/public/events/${encodeURIComponent(event.slug)}/availability`
      : undefined;
  });

  protected readonly saleFailed = computed(() => this.sale.status() === 'error');

  protected readonly offers = computed(() => {
    const live = this.sale.hasValue() ? this.sale.value().ticketTypes : [];
    return (this.found()?.ticketTypes ?? []).map((type) => {
      const now = live.find((candidate) => candidate.id === type.id);
      return {
        id: type.id,
        name: type.name.fr,
        price: now === undefined ? null : formatPrice(now.priceCents),
        // Le prix montera pendant une commande : le total viendra de la sélection.
        mayRise:
          now !== undefined && now.leftAtPrice !== null && now.leftAtPrice < type.maxPerOrder,
        soldOut: now?.remaining === 0,
        closed: now?.onSale === false,
      };
    });
  });

  /** Suspendue ou annulée : l'état lu à l'instant l'emporte sur celui de la page gardée. */
  protected readonly status = computed(() =>
    this.sale.hasValue() ? this.sale.value().status : this.found()?.status,
  );

  protected readonly chosen = signal<string | null>(null);

  protected readonly night = formatNight;
  protected readonly hour = formatHour;

  constructor() {
    afterNextRender(() => this.inBrowser.set(true));
  }

  protected reload(): void {
    this.sale.reload();
  }
}
