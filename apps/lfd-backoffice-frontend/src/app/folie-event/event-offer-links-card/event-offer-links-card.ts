import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import type { FolieEventEventView, FolieEventOfferLinkView } from '@lfd/backoffice-contracts';
import {
  FoldBadgeComponent,
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldLoadingStateComponent,
  FoldPanelHostService,
} from 'fold-ng';

import { NotifyService } from '../../notify.service';
import { Gesture } from '../data/gesture';
import { startLabel } from '../data/labels';
import { OFFER_REASON_LABELS } from '../data/ticketing-labels';
import { TicketingService } from '../data/ticketing.service';
import { OfferLinkPanel, type OfferLinkPanelData } from '../offer-link-panel/offer-link-panel';

type LoadState = 'loading' | 'error' | 'ready';

/**
 * **Les liens d'invitation** : combien de places chacun a données, jusqu'à quand,
 * et son adresse à copier. Un lien se ferme ; les billets déjà pris restent.
 */
@Component({
  selector: 'app-fe-event-offer-links-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldBadgeComponent,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldLoadingStateComponent,
  ],
  templateUrl: './event-offer-links-card.html',
  styleUrl: './event-offer-links-card.scss',
})
export class EventOfferLinksCard {
  private readonly api = inject(TicketingService);
  private readonly panels = inject(FoldPanelHostService);
  private readonly notify = inject(NotifyService);
  protected readonly gesture = new Gesture();

  readonly event = input.required<FolieEventEventView>();
  /** Change quand des billets ont bougé ailleurs sur la fiche. */
  readonly revision = input(0);
  readonly canWrite = input(false);

  protected readonly state = signal<LoadState>('loading');
  private readonly links = signal<readonly FolieEventOfferLinkView[]>([]);
  protected readonly rows = computed(() => {
    const { sessions, ticketTypes } = this.event();
    return this.links().map((link) => ({
      link,
      title: `${OFFER_REASON_LABELS[link.reason]} · ${
        ticketTypes.find(({ id }) => id === link.ticketTypeId)?.name.fr ?? 'Tarif retiré'
      }`,
      subtitle: `${startLabel(
        sessions.find(({ id }) => id === link.sessionId)?.startsAt ?? null,
      )} · créé par ${link.createdBy ?? 'une personne qui n’est plus dans l’équipe'}`,
      claimed: `${link.claimed} sur ${link.maxClaims} prises`,
      until: `Jusqu’au ${UNTIL.format(new Date(Date.parse(link.expiresAt) - 1))} inclus`,
      badge: badgeOf(link),
    }));
  });
  protected readonly canOpen = computed(() => {
    const { status, sessions, ticketTypes } = this.event();
    return (
      this.canWrite() &&
      (status === 'published' || status === 'paused') &&
      sessions.length > 0 &&
      ticketTypes.length > 0
    );
  });

  constructor() {
    const id = computed(() => this.event().id);
    effect(() => {
      const eventId = id();
      this.revision();
      untracked(() => void this.load(eventId));
    });
  }

  async load(id = this.event().id): Promise<void> {
    if (this.links().length === 0) {
      this.state.set('loading');
    }
    try {
      const links = await this.api.offerLinks(id);
      if (id === this.event().id) {
        this.links.set(links);
        this.state.set('ready');
      }
    } catch {
      if (id === this.event().id) {
        this.state.set('error');
      }
    }
  }

  async open(): Promise<void> {
    const { closed } = this.panels.open<OfferLinkPanelData, true>(OfferLinkPanel, {
      data: { event: this.event() },
    });
    if ((await closed) === true) {
      await this.load();
    }
  }

  async copy(url: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(url);
      this.notify.success('Lien copié.');
    } catch {
      this.notify.error('Le lien n’a pas pu être copié : sélectionnez-le et copiez-le.');
    }
  }

  async close(link: FolieEventOfferLinkView): Promise<void> {
    const done = await this.gesture.run('Le lien n’a pas pu être fermé.', () =>
      this.api.closeOfferLink(link.id),
    );
    if (done) {
      this.notify.success('Lien fermé. Les billets déjà pris restent valables.');
      await this.load();
    }
  }
}

const UNTIL = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', dateStyle: 'long' });

function badgeOf({ closedAt, claimed, maxClaims, expiresAt }: FolieEventOfferLinkView) {
  if (closedAt !== null) {
    return { label: 'Fermé', variant: 'neutral' as const };
  }
  if (claimed >= maxClaims) {
    return { label: 'Complet', variant: 'neutral' as const };
  }
  return Date.parse(expiresAt) <= Date.now()
    ? { label: 'Terminé', variant: 'neutral' as const }
    : { label: 'Ouvert', variant: 'success' as const };
}
