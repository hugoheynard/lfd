import { ChangeDetectionStrategy, Component, computed, input, model, output } from '@angular/core';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldListboxComponent,
  FoldLoadingStateComponent,
  type FoldSelectOption,
} from 'fold-ng';

import type { WarehousesRead } from '../data/purchasing-references.service';

/**
 * **Choisir l'entrepôt de destination** d'une commande ou d'un conteneur, ou
 * dire pourquoi on ne peut pas. Aucun appel : l'écran lui donne ce qu'il a lu,
 * `null` tant que la lecture est en cours.
 */
@Component({
  selector: 'app-warehouse-field',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldListboxComponent,
    FoldLoadingStateComponent,
  ],
  templateUrl: './warehouse-field.html',
})
export class WarehouseField {
  readonly warehouses = input.required<WarehousesRead | null>();
  readonly label = input('Entrepôt de destination');
  readonly locationId = model<string | null>(null);
  readonly retry = output();

  protected readonly options = computed<readonly FoldSelectOption<string>[]>(() => {
    const read = this.warehouses();
    return read?.state === 'ready'
      ? read.warehouses.map(({ id, name }) => ({ value: id, label: name }))
      : [];
  });
}
