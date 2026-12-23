import { httpResource } from '@angular/common/http';
import { afterNextRender, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import type { FolieEventPublicTicketsView } from '@lfd/folie-event-contracts';
import { FoldButtonComponent, FoldCalloutComponent, FoldLoadingStateComponent } from 'fold-ng';

import { Gesture } from '../shared/gesture';
import { accessHeaders, PUBLIC_API, PublicApi } from '../shared/public-api';
import { refusalOf } from '../shared/refusal';
import { TableSection } from './table-section/table-section';
import { TicketCard } from './ticket-card/ticket-card';
import { EntryRules } from '../shared/entry-rules/entry-rules';
import { PartnerLogos } from '../shared/partner-logos/partner-logos';

/** Laisse au navigateur le temps de prendre le fichier avant de libérer l'adresse. */
const RELEASE_AFTER_MS = 60_000;

/**
 * **Mes billets**, sans compte : le jeton est dans le fragment du lien reçu
 * (`/billets#<jeton>`). Il y reste — l'effacer casserait le rechargement devant
 * la porte — et ne part vers l'API que dans un en-tête. Le serveur rend une page
 * vide, la même pour tous.
 */
@Component({
  selector: 'app-tickets-page',
  imports: [
    EntryRules,
    PartnerLogos,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldLoadingStateComponent,
    RouterLink,
    TableSection,
    TicketCard,
  ],
  templateUrl: './tickets-page.html',
  styleUrl: './tickets-page.scss',
})
export class TicketsPage {
  private readonly api = inject(PublicApi);
  protected readonly invoicing = new Gesture();

  /** Faux au serveur et pendant l'hydratation : le HTML ne sait rien du jeton. */
  protected readonly inBrowser = signal(false);
  private readonly fragment = toSignal(inject(ActivatedRoute).fragment, { initialValue: null });

  protected readonly token = computed(() => {
    const token = this.inBrowser() ? (this.fragment()?.trim() ?? '') : '';
    return token === '' ? null : token;
  });

  private readonly reading = httpResource<FolieEventPublicTicketsView>(() => {
    const token = this.token();
    return token === null
      ? undefined
      : { url: `${PUBLIC_API}/tickets`, headers: accessHeaders(token) };
  });

  protected readonly view = computed(() => (this.reading.hasValue() ? this.reading.value() : null));
  protected readonly refusal = computed(() => {
    const error = this.reading.error();
    return error === undefined ? null : refusalOf(error);
  });
  protected readonly hasPaid = computed(() => {
    const mine = this.view();
    return (
      mine !== null && !mine.received && mine.tickets.some(({ mention }) => mention === 'paid')
    );
  });

  constructor() {
    afterNextRender(() => this.inBrowser.set(true));
  }

  protected reload(): void {
    this.reading.reload();
  }

  protected async downloadInvoice(token: string): Promise<void> {
    await this.invoicing.run(async () => {
      const address = URL.createObjectURL(await this.api.invoice(token));
      const link = document.createElement('a');
      link.href = address;
      link.download = 'facture.pdf';
      link.click();
      setTimeout(() => URL.revokeObjectURL(address), RELEASE_AFTER_MS);
    });
  }
}
