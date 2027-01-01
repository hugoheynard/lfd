import { httpResource } from '@angular/common/http';
import { afterNextRender, Component, computed, effect, inject, input, signal } from '@angular/core';
import type { FolieEventLiveSaleView } from '@lfd/folie-event-contracts';
import { MediaWidthPipe } from '@lfd/front-ops/media-width';
import {
  FoldBadgeComponent,
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldIconComponent,
  FoldNumberInputComponent,
  FoldTicketArtDirective,
  FoldTicketComponent,
} from 'fold-ng';

import type { EventReading } from '../event.views';
import { MissingPage } from '../missing-page/missing-page';
import { PurchaseForm } from '../purchase-form/purchase-form';
import { type ChosenSeats, RegistrationForm } from '../registration-form/registration-form';
import { formatHour, formatMoment, formatPoster, formatPrice } from '../shared/format';
import { PUBLIC_API } from '../shared/public-api';
import { KeptSelections } from '../shared/purchase/kept-selections';
import { PurchaseApi } from '../shared/purchase/purchase-api';
import { EntryRules } from '../shared/entry-rules/entry-rules';
import { PartnerLogos } from '../shared/partner-logos/partner-logos';

/** Ce que l'API accepte d'étapes en un appel. */
const MAX_STEPS = 20;

/** Un même tarif se prend chez nous et en revente : deux compteurs. */
const resaleKey = (ticketTypeId: string): string => `revente:${ticketTypeId}`;

/**
 * La page d'une soirée. Le serveur rend l'affiche, la date, le lieu et le nom
 * des tarifs ; **le prix et les places se lisent dans le navigateur**, une fois
 * la page affichée, dans un emplacement de taille réservée.
 *
 * Des places gratuites se réservent ici. Dès qu'une place est payante, elles se
 * gardent ici et se paient sur `/achat`.
 */
@Component({
  selector: 'app-event-page',
  imports: [
    EntryRules,
    PartnerLogos,
    FoldBadgeComponent,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldIconComponent,
    FoldNumberInputComponent,
    FoldTicketArtDirective,
    FoldTicketComponent,
    MissingPage,
    PurchaseForm,
    RegistrationForm,
    MediaWidthPipe,
  ],
  templateUrl: './event-page.html',
  styleUrl: './event-page.scss',
})
export class EventPage {
  private readonly purchases = inject(PurchaseApi);
  private readonly kept = inject(KeptSelections);

  /** Posée par le résolveur de la route. */
  readonly event = input.required<EventReading>();

  protected readonly found = computed(() => {
    const reading = this.event();
    return reading.kind === 'found' ? reading.event : null;
  });

  /** Une seule date : elle se lit au-dessus du titre, pas dans une liste. */
  protected readonly onlySession = computed(() => {
    const sessions = this.found()?.sessions ?? [];
    return sessions.length === 1 ? (sessions[0] ?? null) : null;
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
        left: now?.onSale === true && !soldOut ? now.leftAtPrice : null,
        nextPrice: now?.nextPriceCents == null ? null : formatPrice(now.nextPriceCents),
        soldOut,
        closed: now?.onSale === false,
        free: now?.priceCents === 0,
        bookable: now?.onSale === true && !soldOut,
        most,
        count: Math.min(this.counts().get(type.id) ?? 0, Math.max(most, 0)),
      };
    });
  });

  /** Les billets que d'autres clients revendent, à la séance choisie. */
  protected readonly resales = computed(() => {
    const session = this.session();
    return (this.live()?.resales ?? [])
      .filter(({ sessionId }) => sessionId === session?.id)
      .flatMap(({ ticketTypeId, count: available, priceCents }) => {
        const type = this.found()?.ticketTypes.find(({ id }) => id === ticketTypeId);
        const most = Math.min(type?.maxPerOrder ?? 0, available);
        return type === undefined
          ? []
          : [
              {
                id: ticketTypeId,
                name: type.name.fr,
                price: formatPrice(priceCents),
                // Le premier part à ce prix, les suivants peut-être à un autre.
                from: available > 1,
                available,
                most,
                count: Math.min(this.counts().get(resaleKey(ticketTypeId)) ?? 0, most),
              },
            ];
      });
  });
  protected readonly resaleKey = resaleKey;

  /** Une place payante au moins : on garde, puis on paie. Le prix figé sera celui de la garde. */
  protected readonly paying = computed(
    () =>
      this.offers().some(({ bookable, count, free }) => bookable && count > 0 && !free) ||
      this.resales().some(({ count }) => count > 0),
  );

  /** `null` : rien à réserver, ou la séance reste à choisir. */
  protected readonly chosen = computed<ChosenSeats | null>(() => {
    const session = this.session();
    const lines = this.offers()
      .filter(({ bookable, count }) => bookable && count > 0)
      .map(({ id, count }) => ({ ticketTypeId: id, count }));
    const resales = this.resales()
      .filter(({ count }) => count > 0)
      .map(({ id, count }) => ({ ticketTypeId: id, count }));
    return session === undefined || lines.length + resales.length === 0
      ? null
      : { sessionId: session.id, lines, ...(resales.length === 0 ? {} : { resales }) };
  });

  /** Reste affiché après l'envoi, quand les compteurs sont revenus à zéro. */
  protected readonly booking = signal<ChosenSeats | null>(null);
  /** Une réservation de plus repart d'un formulaire neuf, sans le « c'est envoyé » d'avant. */
  protected readonly attempt = signal(0);
  protected readonly shown = computed(() => this.booking() ?? this.chosen());

  protected readonly ongoing = signal(false);

  protected readonly moment = formatMoment;
  protected readonly poster = formatPoster;
  protected readonly hour = formatHour;

  constructor() {
    afterNextRender(() => {
      this.inBrowser.set(true);
      void this.findOngoing();
    });
    this.countSteps();
  }

  /** Un achat commencé ici et encore vivant : on propose de le reprendre. */
  private async findOngoing(): Promise<void> {
    const slug = this.found()?.slug;
    const kept = slug === undefined ? null : this.kept.get(slug);
    if (kept === null || kept.id === null) {
      return;
    }
    try {
      const { state, lines } = await this.purchases.read({ id: kept.id, secret: kept.secret });
      this.ongoing.set(state === 'paying' || (state === 'open' && lines.length > 0));
    } catch {
      // Illisible : la page reste celle d'un visiteur neuf, et garder relira la sélection.
    }
  }

  /** « Vu » et « choisi », une fois par séance et par page : un compteur, sans rien de la personne. */
  private countSteps(): void {
    const counted = new Set<string>();
    const count = (step: 'viewed' | 'selected', ids: readonly string[]) => {
      const fresh = ids.filter((id) => !counted.has(`${step}:${id}`)).slice(0, MAX_STEPS);
      if (fresh.length > 0) {
        fresh.forEach((id) => counted.add(`${step}:${id}`));
        void this.purchases.count({ steps: fresh.map((sessionId) => ({ sessionId, step })) });
      }
    };
    effect(() =>
      count(
        'viewed',
        this.openSessions().map(({ id }) => id),
      ),
    );
    effect(() => {
      const chosen = this.chosen();
      count('selected', chosen === null ? [] : [chosen.sessionId]);
    });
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
