import { Component, computed, inject, input, output, signal } from '@angular/core';
import type { CounterCustomerCard } from '@lfd/backoffice-contracts';
import { companyDisplayName } from '@lfd/contracts';
import {
  FoldButtonComponent,
  FoldCardComponent,
  FoldEmptyStateComponent,
  FoldIconComponent,
  FoldLoadingStateComponent,
  FoldPanelHostService,
  FoldSearchComponent,
} from 'fold-ng';

import { PermissionsStore } from '../../auth/permissions.store';
import { matchesCounterSearch } from '../../comptoir/counter-customer-search';
import { CounterCustomersService } from '../../comptoir/counter-customers.service';
import { EventNewCustomerPanel } from '../event-new-customer-panel/event-new-customer-panel';

type LoadState = 'loading' | 'error' | 'ready';

/** Au-delà, on précise la recherche : la liste entière noierait l'onglet. */
const SHOWN_MAX = 8;

interface CustomerRow {
  readonly id: string;
  readonly name: string;
  readonly detail: string;
}

/**
 * **Choisir le client d'un événement** : un compte pro actif de la liste du
 * comptoir, ou un nouveau client, dont le compte s'ouvre en attente. Ne se monte que pour qui a
 * `b2b_counter:read`, le droit de la liste.
 */
@Component({
  selector: 'app-event-customer-picker',
  imports: [
    FoldButtonComponent,
    FoldCardComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
    FoldLoadingStateComponent,
    FoldSearchComponent,
  ],
  templateUrl: './event-customer-picker.html',
  styleUrl: './event-customer-picker.scss',
})
export class EventCustomerPicker {
  private readonly customers = inject(CounterCustomersService);
  private readonly panels = inject(FoldPanelHostService);
  private readonly permissions = inject(PermissionsStore);

  /** Faux là où un compte tout juste ouvert ne conviendrait pas. */
  readonly creation = input(true);
  /** L'identifiant du compte retenu, de la liste ou tout juste créé. */
  readonly picked = output<string>();

  /** Créer ET lire : un compte en attente ne se relit que par la fiche du Commercial. */
  protected readonly canCreate = computed(
    () =>
      this.creation() &&
      this.permissions.can('b2b_companies:write') &&
      this.permissions.can('b2b_companies:read'),
  );
  protected readonly state = signal<LoadState>('loading');
  protected readonly query = signal('');
  protected readonly cards = signal<readonly CounterCustomerCard[]>([]);

  protected readonly matches = computed<readonly CustomerRow[]>(() =>
    this.cards()
      .filter((card) => matchesCounterSearch(card, this.query()))
      .map((card) => ({
        id: card.id,
        name: companyDisplayName({ raisonSociale: card.name, enseigne: card.tradeName }),
        detail: card.siret === '' ? card.reference : `${card.reference} · SIRET ${card.siret}`,
      })),
  );
  protected readonly rows = computed(() => this.matches().slice(0, SHOWN_MAX));
  protected readonly hidden = computed(() => this.matches().length - this.rows().length);

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.state.set('loading');
    try {
      this.cards.set(await this.customers.list());
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  /** Le panneau rend l'identifiant du compte créé, rien s'il est fermé sans créer. */
  protected async createCustomer(): Promise<void> {
    const companyId = await this.panels.open(EventNewCustomerPanel, {}).closed;
    if (typeof companyId === 'string') {
      this.picked.emit(companyId);
    }
  }
}
