import { ChangeDetectionStrategy, Component, computed, input, model, output } from '@angular/core';
import { FoldButtonComponent, FoldCalloutComponent, FoldLoadingStateComponent } from 'fold-ng';

import { StockPlacePicker } from '../../stock/stock-place-picker/stock-place-picker';
import type { WarehousesRead } from '../data/purchasing-warehouses.service';

/**
 * **Choisir l'entrepôt de destination** d'une commande ou d'un conteneur —
 * ou dire pourquoi on ne peut pas : les emplacements se lisent sous un autre
 * droit que les achats. Aucun appel : l'écran lui donne ce qu'il a lu, `null`
 * tant que la lecture est en cours.
 */
@Component({
  selector: 'app-warehouse-field',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldButtonComponent, FoldCalloutComponent, FoldLoadingStateComponent, StockPlacePicker],
  templateUrl: './warehouse-field.html',
})
export class WarehouseField {
  readonly warehouses = input.required<WarehousesRead | null>();
  readonly label = input('Entrepôt de destination');
  readonly locationId = model<string | null>(null);
  readonly retry = output();

  protected readonly locations = computed(() => {
    const read = this.warehouses();
    return read?.state === 'ready' ? read.locations : [];
  });
  protected readonly none = computed(
    () => !this.locations().some((location) => location.kind === 'warehouse'),
  );
}
