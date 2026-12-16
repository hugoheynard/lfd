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
  FoldPanelFooterComponent,
  FoldPanelHeaderComponent,
  type FoldPanelDefaults,
  FoldPanelRef,
  type FoldSelectOption,
} from 'fold-ng';

import { GestureIntents, sentOnce } from '../../../shared/gesture-intents';
import { PanelGesture } from '../data/gestures';
import { PurchaseOrdersService } from '../data/purchase-orders.service';
import {
  PurchasingReferencesService,
  type WarehousesRead,
} from '../data/purchasing-references.service';
import { SuppliersService } from '../data/suppliers.service';
import { SeasonList } from '../planning/data/season-list';
import { SeasonField } from '../planning/season-field/season-field';
import { WarehouseField } from '../warehouse-field/warehouse-field';

/**
 * **Commencer une commande fournisseur** (`plan-stock.md`, § 4.3) : à qui, et
 * dans quel entrepôt. La devise est celle du fournisseur, et ne change plus.
 * Ferme sur l'identifiant du brouillon.
 *
 * **3 appels** à l'ouverture : les fournisseurs, les entrepôts, les saisons.
 */
@Component({
  selector: 'app-draft-order-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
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
    SeasonField,
    WarehouseField,
  ],
  templateUrl: './draft-order-panel.html',
  styleUrl: './draft-order-panel.scss',
})
export class DraftOrderPanel {
  static readonly foldPanel: FoldPanelDefaults = { side: 'auto', width: 'md' };

  private readonly orders = inject(PurchaseOrdersService);
  private readonly suppliersApi = inject(SuppliersService);
  private readonly references = inject(PurchasingReferencesService);
  private readonly ref = inject<FoldPanelRef<string>>(FoldPanelRef);
  private readonly intents = new GestureIntents();
  protected readonly gesture = new PanelGesture();
  protected readonly seasons = new SeasonList();

  protected readonly state = signal<'loading' | 'error' | 'ready'>('loading');
  protected readonly suppliers = signal<readonly FolieShopSupplierView[]>([]);
  protected readonly warehouses = signal<WarehousesRead | null>(null);

  /** La saisie — publique pour que la spec joue le geste sans le DOM de fold. */
  readonly supplierId = signal<string | null>(null);
  readonly destinationId = signal<string | null>(null);
  readonly estimatedArrivalOn = signal('');
  readonly supplierReference = signal('');
  readonly seasonId = signal<string | null>(null);

  private readonly supplier = computed(
    () => this.suppliers().find(({ id }) => id === this.supplierId()) ?? null,
  );
  protected readonly supplierOptions = computed<readonly FoldSelectOption<string>[]>(() =>
    this.suppliers().map(({ id, name }) => ({ value: id, label: name })),
  );
  protected readonly currencyHint = computed(() => {
    const supplier = this.supplier();
    return supplier === null ? undefined : `Ses prix seront en ${supplier.currencyCode}.`;
  });
  protected readonly arrivalHint = computed(() => {
    const supplier = this.supplier();
    return supplier === null
      ? 'Vide, elle se calcule sur les délais du fournisseur.'
      : `Vide, elle sera dans ${String(supplier.manufacturingLeadDays + supplier.transitLeadDays)} jours, selon les délais du fournisseur.`;
  });
  readonly canSubmit = computed(
    () => this.supplierId() !== null && this.destinationId() !== null && !this.gesture.busy(),
  );

  constructor() {
    void this.load();
    void this.loadWarehouses();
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

  async loadWarehouses(): Promise<void> {
    this.warehouses.set(null);
    this.warehouses.set(await this.references.warehouses());
  }

  protected cancel(): void {
    this.ref.close();
  }

  async submit(): Promise<void> {
    const supplierId = this.supplierId();
    const destinationLocationId = this.destinationId();
    if (supplierId === null || destinationLocationId === null || !this.canSubmit()) {
      return;
    }
    const payload = {
      supplierId,
      destinationLocationId,
      estimatedArrivalOn: this.estimatedArrivalOn() || null,
      supplierReference: this.supplierReference().trim() || null,
      seasonId: this.seasonId(),
    };
    await this.gesture.run('La commande n’a pas pu être commencée.', async () => {
      const { id } = await sentOnce(this.intents, 'draft-order', (key) =>
        this.orders.draft(payload, key),
      );
      this.ref.close(id);
    });
  }
}
