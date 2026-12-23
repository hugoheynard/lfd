import { httpResource } from '@angular/common/http';
import { afterNextRender, Component, computed, input, signal } from '@angular/core';
import type { FolieEventLiveSaleView } from '@lfd/folie-event-contracts';
import {
  FoldBadgeComponent,
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldNumberInputComponent,
} from 'fold-ng';

import type { EventReading } from '../event.views';
import { MissingPage } from '../missing-page/missing-page';
import { type ChosenSeats, RegistrationForm } from '../registration-form/registration-form';
import { formatHour, formatMoment, formatPrice } from '../shared/format';
import { PUBLIC_API } from '../shared/public-api';

/**
 * La page d'une soirée. Le serveur rend l'affiche, la date, le lieu et le nom
 * des tarifs ; **le prix et les places se lisent dans le navigateur**, une fois
 * la page affichée, dans un emplacement de taille réservée.
 *
 * Un tarif gratuit se réserve ici. Un tarif payant montre son prix : l'achat en
 * ligne arrive avec le paiement (FE5).
 */
@Component({
  selector: 'app-event-page',
  imports: [
    FoldBadgeComponent,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldNumberInputComponent,
    MissingPage,
    RegistrationForm,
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
      ? `${PUBLIC_API}/events/${encodeURIComponent(event.slug)}/availability`
      : undefined;
  });
  private readonly live = computed(() => (this.sale.hasValue() ? this.sale.value() : null));

  protected readonly saleFailed = computed(() => this.sale.status() === 'error');

  /** Suspendue ou annulée : l'état lu à l'instant l'emporte sur celui de la page gardée. */
  protected readonly status = computed(() => this.live()?.status ?? this.found()?.status);

  /** Les séances, et les places qui y restent ; une seule ouverte est choisie d'office. */
  protected readonly sessions = computed(() => {
    const live = this.live()?.sessions ?? [];
    return (this.found()?.sessions ?? []).map((session) => {
      const now = live.find(({ id }) => id === session.id);
      return { ...session, remaining: now?.remaining ?? 0, open: now?.open === true };
    });
  });
  protected readonly openSessions = computed(() => this.sessions().filter(({ open }) => open));
  protected readonly pickedSession = signal<string | null>(null);
  private readonly session = computed(() => {
    const open = this.openSessions();
    return open.length === 1 ? open[0] : open.find(({ id }) => id === this.pickedSession());
  });

  private readonly counts = signal<ReadonlyMap<string, number>>(new Map());

  protected readonly offers = computed(() => {
    const live = this.live()?.ticketTypes ?? [];
    const seats = this.session()?.remaining;
    return (this.found()?.ticketTypes ?? []).map((type) => {
      const now = live.find((candidate) => candidate.id === type.id);
      const left = Math.min(now?.remaining ?? type.maxPerOrder, seats ?? type.maxPerOrder);
      const most = Math.min(type.maxPerOrder, left);
      const soldOut = now !== undefined && left <= 0;
      return {
        id: type.id,
        name: type.name.fr,
        price: now === undefined ? null : formatPrice(now.priceCents),
        // Le prix montera pendant une commande : le total viendra de la sélection.
        mayRise:
          now !== undefined && now.leftAtPrice !== null && now.leftAtPrice < type.maxPerOrder,
        soldOut,
        closed: now?.onSale === false,
        free: now?.priceCents === 0,
        bookable: now?.onSale === true && now.priceCents === 0 && !soldOut,
        most,
        count: Math.min(this.counts().get(type.id) ?? 0, Math.max(most, 0)),
      };
    });
  });

  /** Des tarifs payants en vente : l'achat n'est pas encore sur le site. */
  protected readonly paidOffers = computed(() =>
    this.offers().some(({ price, free, closed }) => price !== null && !free && !closed),
  );

  /** `null` : rien à réserver, ou la séance reste à choisir. */
  protected readonly chosen = computed<ChosenSeats | null>(() => {
    const session = this.session();
    const lines = this.offers()
      .filter(({ bookable, count }) => bookable && count > 0)
      .map(({ id, count }) => ({ ticketTypeId: id, count }));
    return session === undefined || lines.length === 0 ? null : { sessionId: session.id, lines };
  });

  /** Reste affiché après l'envoi, quand les compteurs sont revenus à zéro. */
  protected readonly booking = signal<ChosenSeats | null>(null);
  /** Une réservation de plus repart d'un formulaire neuf, sans le « c'est envoyé » d'avant. */
  protected readonly attempt = signal(0);
  protected readonly shown = computed(() => this.booking() ?? this.chosen());

  protected readonly moment = formatMoment;
  protected readonly hour = formatHour;

  constructor() {
    afterNextRender(() => this.inBrowser.set(true));
  }

  protected setCount(id: string, count: number | null): void {
    if (this.booking() !== null) {
      this.booking.set(null);
      this.attempt.update((attempt) => attempt + 1);
    }
    this.counts.update((counts) => new Map(counts).set(id, count ?? 0));
  }

  protected registered(): void {
    this.booking.set(this.chosen());
    this.counts.set(new Map());
    this.sale.reload();
  }

  protected reload(): void {
    this.sale.reload();
  }
}
