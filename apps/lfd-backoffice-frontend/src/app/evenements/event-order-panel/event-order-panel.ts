import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { AddressForm, type PostalAddress } from '@lfd/b2b-ui/address';
import { toPostal, withPostal } from '@lfd/b2b-ui/company';
import type { EventOrderView } from '@lfd/backoffice-contracts';
import type { PickupAddressView } from '@lfd/contracts';
import { httpErrorMessage } from '@lfd/endpoints';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldEmptyStateComponent,
  FoldInputComponent,
  FoldListboxComponent,
  FoldLoadingStateComponent,
  FoldPanelBodyComponent,
  FoldPanelFooterComponent,
  FoldPanelHeaderComponent,
  FoldPanelRef,
  FoldTimeComponent,
  FoldViewToggleComponent,
  type FoldPanelDefaults,
  type FoldViewToggleOption,
} from 'fold-ng';

import { PickupAddressesService } from '../../b2b/reglages/pickup-addresses.service';
import { GestureIntents } from '../../shared/gesture-intents';
import { EventCustomersService, type EventCustomer } from '../event-customers.service';
import { eventDayLabel } from '../event-format';
import {
  TYPED_ADDRESS,
  draftFromOrder,
  emptyOrderDraft,
  fitOrderDraft,
  missingInOrder,
  orderPayloadOf,
  type EventOrderDraft,
} from '../event-order-draft';
import { EventsService } from '../events.service';

export interface EventOrderPanelData {
  readonly eventId: string;
  readonly companyId: string;
  /** Les jours de l'événement, `AAAA-MM-JJ`. */
  readonly days: readonly string[];
  /** La commande à modifier ; `null` : une nouvelle. */
  readonly orderId: string | null;
  /** Ce qui préremplit la saisie : la commande modifiée, ou celle qu'on duplique. */
  readonly source: EventOrderView | null;
}

const ADD_INTENT = 'add-event-order';

/**
 * **Une commande de l'événement** (`les-evenements.md`, § 8) : ce qu'on remet,
 * un jour, à un endroit. Le panneau enregistre et se ferme sur `true` ; un refus
 * s'y affiche, la saisie reste.
 */
@Component({
  selector: 'app-event-order-panel',
  imports: [
    AddressForm,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldEmptyStateComponent,
    FoldInputComponent,
    FoldListboxComponent,
    FoldLoadingStateComponent,
    FoldPanelBodyComponent,
    FoldPanelFooterComponent,
    FoldPanelHeaderComponent,
    FoldTimeComponent,
    FoldViewToggleComponent,
  ],
  templateUrl: './event-order-panel.html',
  styleUrl: './event-order-panel.scss',
})
export class EventOrderPanel {
  static readonly foldPanel: FoldPanelDefaults = { side: 'center', width: 'md', surface: 'solid' };

  private readonly api = inject(EventsService);
  private readonly customers = inject(EventCustomersService);
  private readonly pickupsApi = inject(PickupAddressesService);
  private readonly panel = inject(FoldPanelRef<boolean>);
  private readonly intents = new GestureIntents();

  readonly data = input<EventOrderPanelData | undefined>(undefined);

  protected readonly customer = signal<EventCustomer | null>(null);
  protected readonly loadError = signal<string | null>(null);
  private readonly pickups = signal<readonly PickupAddressView[]>([]);
  protected readonly draft = signal<EventOrderDraft>(emptyOrderDraft(''));
  protected readonly saving = signal(false);
  protected readonly refusal = signal<string | null>(null);

  protected readonly heading = computed(() => {
    const data = this.data();
    if (data === undefined || data.source === null) return 'Nouvelle commande';
    return data.orderId === null ? 'Dupliquer la commande' : 'Modifier la commande';
  });
  protected readonly dayOptions = computed(() =>
    (this.data()?.days ?? []).map((value) => ({ value, label: eventDayLabel(value) })),
  );
  protected readonly methods: readonly FoldViewToggleOption[] = [
    { value: 'pickup', icon: 'store', label: 'Retrait' },
    { value: 'delivery', icon: 'truck', label: 'Livraison' },
  ];
  protected readonly pickupOptions = computed(() =>
    this.pickups().map((point) => ({ value: point.id, label: point.label || point.ville })),
  );
  protected readonly addressOptions = computed(() => [
    ...(this.customer()?.addresses ?? []).map((entry) => ({
      value: entry.id,
      label: [entry.label, entry.ligne1, `${entry.codePostal} ${entry.ville}`]
        .filter((part) => part.trim() !== '')
        .join(', '),
    })),
    { value: TYPED_ADDRESS, label: 'Autre adresse' },
  ]);
  protected readonly typing = computed(() => this.draft().addressId === TYPED_ADDRESS);
  protected readonly typedPostal = computed(() => toPostal(this.draft().typedAddress));

  protected readonly payload = computed(() => {
    const customer = this.customer();
    return customer === null ? null : orderPayloadOf(this.draft(), customer);
  });
  protected readonly missing = computed(() => {
    const customer = this.customer();
    return customer === null ? '' : missingInOrder(this.draft(), customer).join(', ');
  });

  constructor() {
    effect(() => {
      if (this.data() !== undefined) {
        untracked(() => void this.load());
      }
    });
  }

  protected patch(change: Partial<EventOrderDraft>): void {
    this.draft.update((draft) => ({ ...draft, ...change }));
  }

  protected chooseMethod(value: string): void {
    if (value === 'pickup' || value === 'delivery') {
      this.patch({ method: value });
    }
  }

  protected typeAddress(postal: PostalAddress): void {
    this.patch({ typedAddress: withPostal(this.draft().typedAddress, postal) });
  }

  protected async load(): Promise<void> {
    const data = this.data();
    if (data === undefined) {
      return;
    }
    this.loadError.set(null);
    try {
      const [customer, pickups] = await Promise.all([
        this.customers.read(data.companyId),
        this.pickupsApi.listFor(data.companyId),
      ]);
      if (customer === undefined) {
        this.loadError.set('Le client de l’événement est introuvable : vérifiez-le dans l’onglet.');
        return;
      }
      const draft =
        data.source === null
          ? emptyOrderDraft(data.days[0] ?? '')
          : draftFromOrder(data.source, customer);
      this.pickups.set(pickups);
      this.draft.set(fitOrderDraft(draft, customer, pickups));
      this.customer.set(customer);
    } catch (error) {
      this.loadError.set(httpErrorMessage(error, 'Le client de l’événement n’a pas pu être lu.'));
    }
  }

  protected async submit(): Promise<void> {
    const data = this.data();
    const payload = this.payload();
    if (data === undefined || payload === null || this.saving()) {
      return;
    }
    this.saving.set(true);
    this.refusal.set(null);
    try {
      if (data.orderId === null) {
        // La saisie dans le sujet : corrigée après un envoi perdu, elle est un autre geste.
        const subject = `${ADD_INTENT}:${JSON.stringify(payload)}`;
        await this.api.addOrder(data.eventId, payload, this.intents.keyFor(subject));
        this.intents.done(subject);
      } else {
        await this.api.reviseOrder(data.eventId, data.orderId, payload);
      }
      this.panel.close(true);
    } catch (error) {
      this.refusal.set(httpErrorMessage(error, 'La commande n’a pas pu être enregistrée.'));
    } finally {
      this.saving.set(false);
    }
  }

  protected close(): void {
    this.panel.close();
  }
}
