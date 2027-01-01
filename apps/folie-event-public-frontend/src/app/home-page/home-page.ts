import { httpResource } from '@angular/common/http';
import { afterNextRender, Component, computed, input, signal } from '@angular/core';
import type { FolieEventTeaserSaleView } from '@lfd/folie-event-contracts';
import { FoldButtonComponent, FoldCalloutComponent } from 'fold-ng';

import type { HomeReading } from '../event.views';
import { PUBLIC_API } from '../shared/public-api';
import { EventTicket } from './event-ticket/event-ticket';

/** Au-delà, un rendez-vous de chaque soir ferait de l'accueil un calendrier. */
const SHOWN_FIRST = 9;

/**
 * **L'accueil** : la prochaine soirée en grand, les suivantes en billets, et ce
 * qu'on se demande avant de payer. Les prix se lisent une fois pour toutes les
 * cartes, dans le navigateur ; s'ils ne viennent pas, chaque carte mène quand
 * même à sa soirée.
 */
@Component({
  selector: 'app-home-page',
  imports: [EventTicket, FoldButtonComponent, FoldCalloutComponent],
  templateUrl: './home-page.html',
  styleUrl: './home-page.scss',
})
export class HomePage {
  /** Posée par le résolveur de la route. */
  readonly programme = input.required<HomeReading>();

  protected readonly readable = computed(() => this.programme().kind === 'programme');
  private readonly events = computed(() => {
    const programme = this.programme();
    return programme.kind === 'programme' ? programme.events : [];
  });
  protected readonly next = computed(() => this.events()[0] ?? null);
  protected readonly all = signal(false);
  protected readonly others = computed(() =>
    this.events().slice(1, this.all() ? undefined : SHOWN_FIRST + 1),
  );
  protected readonly more = computed(() => this.events().length - 1 - this.others().length);

  /** Faux au serveur et pendant l'hydratation : le HTML gardé n'a aucun prix. */
  private readonly inBrowser = signal(false);
  private readonly sales = httpResource<readonly FolieEventTeaserSaleView[]>(() =>
    this.inBrowser() && this.events().length > 0 ? `${PUBLIC_API}/event-sales` : undefined,
  );
  private readonly bySlug = computed(
    () =>
      new Map((this.sales.hasValue() ? this.sales.value() : []).map((sale) => [sale.slug, sale])),
  );

  constructor() {
    afterNextRender(() => this.inBrowser.set(true));
  }

  protected saleOf(slug: string): FolieEventTeaserSaleView | null {
    return this.bySlug().get(slug) ?? null;
  }
}
