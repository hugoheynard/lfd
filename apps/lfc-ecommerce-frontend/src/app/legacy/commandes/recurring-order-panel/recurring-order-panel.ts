import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import type {
  CreateSubscriptionPayload,
  FulfillmentMethod,
  CustomerOrderView,
  Recurrence,
} from '@lfd/contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldListboxComponent,
  type FoldPanelDefaults,
  FoldPanelFooterComponent,
  FoldPanelHeaderComponent,
  FoldPanelRef,
  type FoldSelectOption,
  FoldViewToggleComponent,
  type FoldViewToggleOption,
} from 'fold-ng';
import { RouterLink } from '@angular/router';

import { RECURRENCE_OPTIONS, todayIso } from '@lfd/b2b-ui/subscription';
import { httpErrorMessage } from '@lfd/endpoints';
import { ClientAudience } from '../../../client/client-audience.service';
import { defaultSalesTermsSide, SALES_TERMS_SIDE_PARAM } from '../../../client/sales-terms-side';
import { NotifyService } from '../../../notify.service';
import { PickupAddressesService } from '../../entreprises/pickup-addresses.service';
import { SubscriptionsService } from '../subscriptions.service';

/** Un champ d'adresse coursier libre. */
type AddressField = 'ligne1' | 'ligne2' | 'codePostal' | 'ville';

/**
 * Panneau **Transformer en panier récurrent** — un formulaire qui fige, depuis
 * une commande, un gabarit répété : rythme, période (début/fin), acheminement
 * (retrait / coursier + adresse libre), et le rappel du **paiement carte**. Les
 * lignes viennent de la commande d'origine. Ouvert via `open(Cmp, { data: order })`.
 */
@Component({
  selector: 'app-recurring-order-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldPanelHeaderComponent,
    FoldPanelFooterComponent,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldListboxComponent,
    FoldViewToggleComponent,
    RouterLink,
  ],
  templateUrl: './recurring-order-panel.html',
  styleUrl: './recurring-order-panel.scss',
})
export class RecurringOrderPanel {
  static readonly foldPanel: FoldPanelDefaults = { modal: true, surface: 'solid', side: 'auto' };

  /** Commande d'origine (ses lignes alimentent le gabarit). */
  readonly data = input.required<CustomerOrderView>();

  private readonly ref = inject(FoldPanelRef);
  private readonly subscriptions = inject(SubscriptionsService);
  private readonly notify = inject(NotifyService);
  protected readonly pickups = inject(PickupAddressesService);
  private readonly audience = inject(ClientAudience);

  /** La page des CGV, ouverte sur le texte de la clientèle qui commande. */
  protected readonly salesTermsQuery = computed(() => ({
    [SALES_TERMS_SIDE_PARAM]: defaultSalesTermsSide(this.audience.shown()),
  }));

  protected readonly recurrenceOptions: readonly FoldViewToggleOption[] = RECURRENCE_OPTIONS.map(
    (option) => ({ value: option.value, label: option.label }),
  );
  protected readonly fulfilOptions: readonly FoldViewToggleOption[] = [
    { value: 'pickup', icon: 'store', label: 'Retrait' },
    { value: 'delivery', icon: 'truck', label: 'Coursier' },
  ];

  protected readonly recurrence = signal<Recurrence>('weekly');
  protected readonly startDate = signal<string>(todayIso());
  protected readonly endDate = signal<string>('');
  protected readonly method = signal<FulfillmentMethod>('pickup');
  protected readonly pickupId = signal<string>('');
  protected readonly address = signal<Record<AddressField, string>>({
    ligne1: '',
    ligne2: '',
    codePostal: '',
    ville: '',
  });
  protected readonly submitting = signal(false);
  /**
   * Le refus du serveur, dit DANS le panneau (lot A5, 2026-10-26) : c'était un
   * toast, inerte derrière ce panneau modal, donc jamais annoncé.
   */
  protected readonly refusal = signal<string | null>(null);

  protected readonly isCourier = computed(() => this.method() === 'delivery');

  /**
   * Le créneau de chaque échéance : celui de la commande d'origine, honoré
   * même si l'adresse ne le propose plus le jour servi (Hugo, 2026-11-24).
   * Une commande sans créneau ne donne pas de panier.
   */
  protected readonly window = computed(() => this.data().fulfillment.window.value);

  /** Le créneau tel qu'on le lit : « 08:00 – 10:00 » ou « avant 10:00 ». */
  protected readonly windowLabel = computed(() => {
    const window = this.window();
    if (window === null) {
      return null;
    }
    if (window.start === window.end) {
      return `à ${window.end}`;
    }
    return window.start === null ? `avant ${window.end}` : `${window.start} – ${window.end}`;
  });

  /** Les points de retrait, en options de listbox — libellé identique à l'ancien. */
  protected readonly pickupOptions = computed<readonly FoldSelectOption<string>[]>(() =>
    this.pickups.addresses().map((point) => ({
      value: point.id,
      label: `${point.label || point.ville} — ${point.ligne1}, ${point.codePostal} ${point.ville}`,
    })),
  );

  /** Formulaire prêt : coursier ⇒ adresse minimale ; retrait ⇒ un point choisi ou qui s'impose. */
  protected readonly ready = computed(() => {
    if (this.startDate() === '' || this.window() === null) {
      return false;
    }
    if (this.isCourier()) {
      const a = this.address();
      return a.ligne1.trim() !== '' && a.codePostal.trim() !== '' && a.ville.trim() !== '';
    }
    return this.pickupId() !== '' || this.pickups.preselectedPickup() !== null;
  });

  constructor() {
    // Pré-remplit une fois depuis la commande (mode + adresse de livraison figée).
    let prefilled = false;
    effect(() => {
      const order = this.data();
      if (prefilled) {
        return;
      }
      prefilled = true;
      this.method.set(order.fulfillmentMethod);
      const a = order.deliveryAddress;
      if (a !== null) {
        this.address.set({
          ligne1: a.ligne1,
          ligne2: a.ligne2,
          codePostal: a.codePostal,
          ville: a.ville,
        });
      }
    });
  }

  protected onRecurrence(value: string): void {
    this.recurrence.set(value === 'monthly' || value === 'biweekly' ? value : 'weekly');
  }

  protected onMethod(value: string): void {
    this.method.set(value === 'delivery' ? 'delivery' : 'pickup');
  }

  protected onDate(which: 'start' | 'end', event: Event): void {
    const el = event.target;
    const value = el instanceof HTMLInputElement ? el.value : '';
    (which === 'start' ? this.startDate : this.endDate).set(value);
  }

  protected onAddress(field: AddressField, event: Event): void {
    const el = event.target;
    if (el instanceof HTMLInputElement) {
      this.address.update((a) => ({ ...a, [field]: el.value }));
    }
  }

  protected submit(): void {
    if (!this.ready() || this.submitting()) {
      return;
    }
    this.submitting.set(true);
    this.refusal.set(null);
    const order = this.data();
    const courier = this.isCourier();
    const a = this.address();
    const window = this.window();
    if (window === null) {
      this.submitting.set(false);
      return;
    }
    const payload: CreateSubscriptionPayload = {
      fromOrderId: order.id,
      recurrence: this.recurrence(),
      startDate: this.startDate(),
      endDate: this.endDate() === '' ? null : this.endDate(),
      fulfillmentMethod: this.method(),
      deliveryAddress: courier
        ? {
            label: '',
            ligne1: a.ligne1.trim(),
            ligne2: a.ligne2.trim(),
            codePostal: a.codePostal.trim(),
            ville: a.ville.trim(),
            pays: 'France',
          }
        : null,
      pickupAddressId: courier
        ? null
        : this.pickupId() || (this.pickups.preselectedPickup()?.id ?? null),
      requestedWindow: window,
      lines: order.lines.map((line) => ({ sku: line.sku, quantity: line.quantity })),
      note: '',
    };
    this.subscriptions.create(payload).subscribe({
      next: () => {
        this.notify.success('Panier récurrent créé.');
        this.ref.close(true);
      },
      error: (error: unknown) => {
        this.submitting.set(false);
        this.refusal.set(httpErrorMessage(error));
      },
    });
  }

  protected close(): void {
    this.ref.close();
  }
}
