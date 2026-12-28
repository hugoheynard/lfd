import {
  Component,
  computed,
  effect,
  inject,
  input,
  model,
  signal,
  untracked,
} from '@angular/core';
import { httpErrorMessage } from '@lfd/endpoints';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldFieldsetComponent,
  FoldListboxComponent,
  FoldLoadingStateComponent,
} from 'fold-ng';

import { PermissionsStore } from '../../auth/permissions.store';
import { EventCustomerPicker } from '../event-customer-picker/event-customer-picker';
import { EventCustomersService, type EventCustomer } from '../event-customers.service';

/** Le compte maison de l'atelier, en cours de saisie. */
export interface WorkshopAccountDraft {
  readonly companyId: string;
  readonly companyName: string;
  /** `null` : l'acheteur reste à choisir. */
  readonly buyerUserId: string | null;
  readonly buyerName: string;
}

/**
 * **Le compte qui commandera à l'atelier** : une de nos maisons, et la personne
 * au nom de qui l'on commande. Facultatif jusqu'à la première commande. Les
 * comptes se lisent avec le droit du comptoir ; sans lui, le compte enregistré
 * se montre et reste tel quel.
 */
@Component({
  selector: 'app-event-workshop-account',
  imports: [
    EventCustomerPicker,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldFieldsetComponent,
    FoldListboxComponent,
    FoldLoadingStateComponent,
  ],
  templateUrl: './event-workshop-account.html',
  styleUrl: './event-workshop-account.scss',
})
export class EventWorkshopAccount {
  private readonly customers = inject(EventCustomersService);
  private readonly permissions = inject(PermissionsStore);

  readonly account = model.required<WorkshopAccountDraft | null>();
  readonly canWrite = input(true);

  protected readonly picking = signal(false);
  protected readonly reading = signal(false);
  protected readonly refusal = signal<string | null>(null);
  protected readonly customer = signal<EventCustomer | null>(null);

  protected readonly canChoose = computed(
    () => this.canWrite() && this.permissions.can('b2b_counter:read'),
  );
  protected readonly buyerOptions = computed(() =>
    (this.customer()?.buyers ?? []).map((buyer) => ({
      value: buyer.userId,
      label: `${buyer.firstName} ${buyer.lastName}`.trim() || buyer.email,
    })),
  );
  /** Un acheteur enregistré qui n'est plus proposé redevient à choisir. */
  protected readonly buyer = computed(() => {
    const chosen = this.account()?.buyerUserId ?? null;
    return this.buyerOptions().some(({ value }) => value === chosen) ? chosen : null;
  });
  private readonly companyId = computed(() => this.account()?.companyId ?? null);

  constructor() {
    effect(() => {
      const companyId = this.companyId();
      if (companyId !== null && this.canChoose()) {
        untracked(() => void this.readRecorded(companyId));
      }
    });
  }

  protected async pick(companyId: string): Promise<void> {
    const customer = await this.read(companyId);
    if (customer === null) {
      return;
    }
    if (!customer.payerIsInHouse || customer.status !== 'active') {
      this.refusal.set(
        `${customer.displayName} n’est pas une de nos maisons en activité : l’atelier se commande avec un compte maison, qui n’est pas facturé.`,
      );
      return;
    }
    this.picking.set(false);
    this.customer.set(customer);
    this.account.set({
      companyId,
      companyName: customer.displayName,
      buyerUserId: null,
      buyerName: '',
    });
  }

  protected chooseBuyer(buyerUserId: string): void {
    const label = this.buyerOptions().find(({ value }) => value === buyerUserId)?.label ?? '';
    this.account.update((account) =>
      account === null ? null : { ...account, buyerUserId, buyerName: label },
    );
  }

  protected clear(): void {
    this.customer.set(null);
    this.picking.set(false);
    this.refusal.set(null);
    this.account.set(null);
  }

  private async readRecorded(companyId: string): Promise<void> {
    if (this.customer()?.id !== companyId) {
      this.customer.set(await this.read(companyId));
    }
  }

  /** `null` : illisible, et la raison est à l'écran. */
  private async read(companyId: string): Promise<EventCustomer | null> {
    this.refusal.set(null);
    this.reading.set(true);
    try {
      const customer = await this.customers.read(companyId);
      if (customer === undefined) {
        this.refusal.set('Ce compte est introuvable.');
      }
      return customer ?? null;
    } catch (error) {
      this.refusal.set(httpErrorMessage(error, 'Ce compte n’a pas pu être lu.'));
      return null;
    } finally {
      this.reading.set(false);
    }
  }
}
