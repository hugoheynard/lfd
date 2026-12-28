import { Component, computed, inject, input, linkedSignal, signal } from '@angular/core';
import type {
  EventSupplierKind,
  EventSupplierView,
  ReviseEventSupplierPayload,
} from '@lfd/backoffice-contracts';
import { httpErrorMessage } from '@lfd/endpoints';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldInputComponent,
  FoldListboxComponent,
  FoldPanelBodyComponent,
  FoldPanelFooterComponent,
  FoldPanelHeaderComponent,
  FoldPanelRef,
  type FoldPanelDefaults,
} from 'fold-ng';

import { GestureIntents } from '../../shared/gesture-intents';
import { SUPPLIER_KIND_LABELS } from '../event-format';
import { EventSuppliersService } from '../event-suppliers.service';
import {
  EventWorkshopAccount,
  type WorkshopAccountDraft,
} from '../event-workshop-account/event-workshop-account';

export interface EventSupplierPanelData {
  /** Le fournisseur à modifier ; `null` : un nouveau. */
  readonly supplier: EventSupplierView | null;
  /** Un atelier est déjà en vigueur : un second serait refusé. */
  readonly hasWorkshop: boolean;
}

/**
 * **Une entité du groupe** : son nom, sa nature, et pour l'atelier son compte maison.
 * La nature ne change plus ensuite. Le panneau enregistre et se ferme sur
 * `true` ; un refus s'y affiche, la saisie reste.
 */
@Component({
  selector: 'app-event-supplier-panel',
  imports: [
    EventWorkshopAccount,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldInputComponent,
    FoldListboxComponent,
    FoldPanelBodyComponent,
    FoldPanelFooterComponent,
    FoldPanelHeaderComponent,
  ],
  templateUrl: './event-supplier-panel.html',
  styleUrl: './event-supplier-panel.scss',
})
export class EventSupplierPanel {
  static readonly foldPanel: FoldPanelDefaults = { side: 'center', width: 'md', surface: 'solid' };

  private readonly api = inject(EventSuppliersService);
  private readonly panel = inject(FoldPanelRef<boolean>);
  private readonly intents = new GestureIntents();

  readonly data = input<EventSupplierPanelData>({ supplier: null, hasWorkshop: false });

  protected readonly supplier = computed(() => this.data().supplier);
  protected readonly name = linkedSignal(() => this.supplier()?.name ?? '');
  protected readonly kind = linkedSignal<EventSupplierKind>(
    () => this.supplier()?.kind ?? (this.data().hasWorkshop ? 'external' : 'workshop'),
  );
  protected readonly account = linkedSignal<WorkshopAccountDraft | null>(
    () => this.supplier()?.account ?? null,
  );
  protected readonly saving = signal(false);
  protected readonly refusal = signal<string | null>(null);

  protected readonly kinds = computed(() => [
    {
      value: 'workshop' as const,
      label: SUPPLIER_KIND_LABELS.workshop,
      disabled: this.data().hasWorkshop,
    },
    { value: 'external' as const, label: SUPPLIER_KIND_LABELS.external },
  ]);

  /** `null` : le nom manque, ou un compte est choisi sans acheteur. */
  private readonly payload = computed<ReviseEventSupplierPayload | null>(() => {
    const name = this.name().trim();
    if (name === '') {
      return null;
    }
    const account = this.kind() === 'workshop' ? this.account() : null;
    if (account === null) {
      return { name, account: null };
    }
    const { companyId, buyerUserId } = account;
    return buyerUserId === null ? null : { name, account: { companyId, buyerUserId } };
  });
  protected readonly savable = computed(() => {
    const payload = this.payload();
    const known = this.supplier();
    return (
      payload !== null &&
      (known === null ||
        payload.name !== known.name ||
        payload.account?.companyId !== known.account?.companyId ||
        payload.account?.buyerUserId !== known.account?.buyerUserId)
    );
  });

  protected async submit(): Promise<void> {
    const payload = this.payload();
    if (payload === null || !this.savable() || this.saving()) {
      return;
    }
    this.saving.set(true);
    this.refusal.set(null);
    try {
      const known = this.supplier();
      if (known === null) {
        const created = { ...payload, kind: this.kind() };
        const subject = `create-event-supplier:${JSON.stringify(created)}`;
        await this.api.create(created, this.intents.keyFor(subject));
        this.intents.done(subject);
      } else {
        await this.api.revise(known.id, payload);
      }
      this.panel.close(true);
    } catch (error) {
      this.refusal.set(httpErrorMessage(error, 'L’entité n’a pas pu être enregistrée.'));
    } finally {
      this.saving.set(false);
    }
  }

  protected close(): void {
    this.panel.close();
  }
}
