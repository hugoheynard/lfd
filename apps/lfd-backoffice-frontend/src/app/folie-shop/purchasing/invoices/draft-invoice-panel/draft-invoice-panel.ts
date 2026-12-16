import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import type { FolieShopSupplierView } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldDateComponent,
  FoldEmptyStateComponent,
  FoldInputComponent,
  FoldListboxComponent,
  FoldLoadingStateComponent,
  FoldPanelBodyComponent,
  type FoldPanelDefaults,
  FoldPanelFooterComponent,
  FoldPanelHeaderComponent,
  FoldPanelRef,
} from 'fold-ng';

import { GestureIntents } from '../../../../shared/gesture-intents';
import { CurrencyField } from '../../currency-field/currency-field';
import { CurrencyList } from '../../data/currency-list';
import { PanelGesture } from '../../data/gestures';
import { SuppliersService } from '../../data/suppliers.service';
import { SupplierInvoicesService } from '../data/supplier-invoices.service';

/**
 * **Saisir une facture fournisseur** (`plan-stock.md`, § 4.7) : de qui, quel
 * numéro, quelle date, quelle devise. Le fournisseur et la devise ne changent
 * plus ensuite. Ferme sur l'identifiant du brouillon.
 *
 * **2 appels** à l'ouverture : les fournisseurs, les devises.
 */
@Component({
  selector: 'app-draft-invoice-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CurrencyField,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldDateComponent,
    FoldEmptyStateComponent,
    FoldInputComponent,
    FoldListboxComponent,
    FoldLoadingStateComponent,
    FoldPanelBodyComponent,
    FoldPanelFooterComponent,
    FoldPanelHeaderComponent,
  ],
  templateUrl: './draft-invoice-panel.html',
  styleUrl: './draft-invoice-panel.scss',
})
export class DraftInvoicePanel {
  static readonly foldPanel: FoldPanelDefaults = { side: 'auto', width: 'md' };

  private readonly api = inject(SupplierInvoicesService);
  private readonly suppliersApi = inject(SuppliersService);
  private readonly ref = inject<FoldPanelRef<string>>(FoldPanelRef);
  private readonly intents = new GestureIntents();
  protected readonly gesture = new PanelGesture();
  protected readonly currencies = new CurrencyList();

  protected readonly state = signal<'loading' | 'error' | 'ready'>('loading');
  private readonly suppliers = signal<readonly FolieShopSupplierView[]>([]);
  protected readonly supplierOptions = computed(() =>
    this.suppliers().map(({ id, name }) => ({ value: id, label: name })),
  );

  /** La saisie — publique pour que la spec joue le geste sans le DOM de fold. */
  readonly supplierId = signal<string | null>(null);
  readonly number = signal('');
  readonly issuedOn = signal('');
  readonly currencyCode = signal<string | null>(null);
  readonly canSubmit = computed(
    () =>
      this.supplierId() !== null &&
      this.number().trim() !== '' &&
      this.issuedOn() !== '' &&
      this.currencyCode() !== null &&
      !this.gesture.busy(),
  );

  constructor() {
    void this.load();
  }

  async load(): Promise<void> {
    this.state.set('loading');
    try {
      this.suppliers.set(await this.suppliersApi.list('active'));
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  /** La devise du fournisseur est la plus probable ; elle se change. */
  chooseSupplier(id: string): void {
    this.supplierId.set(id);
    this.currencyCode.set(this.suppliers().find((one) => one.id === id)?.currencyCode ?? null);
  }

  protected cancel(): void {
    this.ref.close();
  }

  async submit(): Promise<void> {
    const [supplierId, currencyCode] = [this.supplierId(), this.currencyCode()];
    if (supplierId === null || currencyCode === null || !this.canSubmit()) {
      return;
    }
    const payload = {
      supplierId,
      number: this.number().trim(),
      issuedOn: this.issuedOn(),
      currencyCode,
    };
    await this.gesture.run('La facture n’a pas pu être saisie.', async () => {
      const { id } = await this.api.draft(payload, this.intents.keyFor(JSON.stringify(payload)));
      this.ref.close(id);
    });
  }
}
