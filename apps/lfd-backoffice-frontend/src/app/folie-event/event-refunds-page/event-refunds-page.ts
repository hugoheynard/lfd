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
import type { FolieEventEventView } from '@lfd/backoffice-contracts';
import { FoldBackLinkComponent, FoldPageLayoutComponent } from 'fold-ng';

import { PermissionsStore } from '../../auth/permissions.store';
import { TicketedEventsService } from '../data/ticketed-events.service';
import { EventResalesCard } from '../event-resales-card/event-resales-card';
import { RefundTrackingCard } from '../refund-tracking-card/refund-tracking-card';
import { RefundWishesCard } from '../refund-wishes-card/refund-wishes-card';
import { RefundsDueCard } from '../refunds-due-card/refunds-due-card';

/**
 * **Les remboursements d'un événement** : le suivi de son annulation, les
 * demandes des acheteurs, ce qui reste à rembourser, et les reventes entre
 * clients. Un geste dans une carte fait relire les autres. Le titre de l'événement est un confort : la page
 * marche sans le droit du programme.
 */
@Component({
  selector: 'app-fe-event-refunds-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldBackLinkComponent,
    FoldPageLayoutComponent,
    EventResalesCard,
    RefundTrackingCard,
    RefundWishesCard,
    RefundsDueCard,
  ],
  templateUrl: './event-refunds-page.html',
  styleUrl: './event-refunds-page.scss',
})
export class EventRefundsPage {
  private readonly events = inject(TicketedEventsService);
  private readonly permissions = inject(PermissionsStore);

  /** Le segment `:id` de la route. */
  readonly id = input.required<string>();

  private readonly event = signal<FolieEventEventView | null>(null);
  protected readonly canReadEvent = computed(() =>
    this.permissions.can('folie_event_programme:read'),
  );
  protected readonly canRefund = computed(() => this.permissions.can('folie_event_refunds:write'));
  protected readonly canReadGuests = computed(() =>
    this.permissions.can('folie_event_guests:read'),
  );
  protected readonly canWriteGuests = computed(() =>
    this.permissions.can('folie_event_guests:write'),
  );
  /** Monte à chaque geste : les cartes se relisent. */
  protected readonly revision = signal(0);
  protected readonly subject = computed(() => {
    const event = this.event();
    return event === null
      ? 'L’argent rendu et à rendre de cet événement.'
      : `${event.title.fr} · ${event.number}`;
  });

  constructor() {
    effect(() => {
      const id = this.id();
      const readable = this.canReadEvent();
      untracked(() => void this.readEvent(id, readable));
    });
  }

  protected moneyMoved(): void {
    this.revision.update((count) => count + 1);
  }

  private async readEvent(id: string, readable: boolean): Promise<void> {
    this.event.set(null);
    if (!readable) {
      return;
    }
    try {
      const event = await this.events.one(id);
      if (id === this.id()) {
        this.event.set(event);
      }
    } catch {
      // Le titre manque, la page reste entière : chaque carte dit ses propres échecs.
      this.event.set(null);
    }
  }
}
