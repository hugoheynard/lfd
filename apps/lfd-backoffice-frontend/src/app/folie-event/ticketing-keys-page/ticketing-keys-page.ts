import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import type { FolieEventTicketingKeyRingView } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldEmptyStateComponent,
  FoldLoadingStateComponent,
  FoldPageLayoutComponent,
} from 'fold-ng';

import { PermissionsStore } from '../../auth/permissions.store';
import { TicketingKeysService } from '../data/ticketing-keys.service';
import { TicketingKeyCard } from '../ticketing-key-card/ticketing-key-card';

type LoadState = 'loading' | 'error' | 'ready';

/** **Les clés des billets** : celle qui signe les QR, celle qui signe les liens. */
@Component({
  selector: 'app-fe-ticketing-keys-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldEmptyStateComponent,
    FoldLoadingStateComponent,
    FoldPageLayoutComponent,
    TicketingKeyCard,
  ],
  templateUrl: './ticketing-keys-page.html',
})
export class TicketingKeysPage {
  private readonly api = inject(TicketingKeysService);
  private readonly permissions = inject(PermissionsStore);

  protected readonly state = signal<LoadState>('loading');
  protected readonly rings = signal<readonly FolieEventTicketingKeyRingView[]>([]);
  /** La relecture a échoué : l'écran montre l'état d'avant. */
  protected readonly stale = signal(false);
  protected readonly canWrite = computed(() => this.permissions.can('folie_event_keys:write'));

  constructor() {
    void this.load();
  }

  /** Une relecture laisse les cartes en place : elles gardent leur refus et « Recommencer ». */
  async load(): Promise<void> {
    if (this.state() === 'error') {
      this.state.set('loading');
    }
    try {
      this.rings.set((await this.api.read()).rings);
      this.stale.set(false);
      this.state.set('ready');
    } catch {
      if (this.state() === 'ready') {
        this.stale.set(true);
      } else {
        this.state.set('error');
      }
    }
  }
}
