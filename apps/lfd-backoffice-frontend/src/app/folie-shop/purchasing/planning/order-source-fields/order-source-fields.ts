import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  model,
  type OnInit,
  signal,
} from '@angular/core';
import type { FolieShopSupplierView } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldListboxComponent,
  FoldLoadingStateComponent,
  type FoldSelectOption,
} from 'fold-ng';

import {
  PurchasingReferencesService,
  type WarehousesRead,
} from '../../data/purchasing-references.service';
import { SuppliersService } from '../../data/suppliers.service';
import { WarehouseField } from '../../warehouse-field/warehouse-field';

/**
 * **À qui commander, et pour quel entrepôt**, quand les achats ne le savent pas
 * (`plan-stock.md`, § 10.3). Ne demande que ce qui manque, et ne lit que cela :
 * **1 appel** par champ montré.
 */
@Component({
  selector: 'app-order-source-fields',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldListboxComponent,
    FoldLoadingStateComponent,
    WarehouseField,
  ],
  templateUrl: './order-source-fields.html',
  styleUrl: './order-source-fields.scss',
})
export class OrderSourceFields implements OnInit {
  private readonly suppliersApi = inject(SuppliersService);
  private readonly references = inject(PurchasingReferencesService);

  readonly asksSupplier = input(false);
  readonly asksWarehouse = input(false);
  readonly supplierId = model<string | null>(null);
  readonly warehouseId = model<string | null>(null);

  protected readonly suppliers = signal<readonly FolieShopSupplierView[] | null>(null);
  protected readonly suppliersFailed = signal(false);
  protected readonly warehouses = signal<WarehousesRead | null>(null);
  protected readonly supplierOptions = computed<readonly FoldSelectOption<string>[]>(() =>
    (this.suppliers() ?? []).map(({ id, name }) => ({ value: id, label: name })),
  );

  ngOnInit(): void {
    if (this.asksSupplier()) {
      void this.loadSuppliers();
    }
    if (this.asksWarehouse()) {
      void this.loadWarehouses();
    }
  }

  async loadSuppliers(): Promise<void> {
    this.suppliersFailed.set(false);
    try {
      this.suppliers.set(await this.suppliersApi.list('active'));
    } catch {
      this.suppliersFailed.set(true);
    }
  }

  async loadWarehouses(): Promise<void> {
    this.warehouses.set(null);
    this.warehouses.set(await this.references.warehouses());
  }
}
