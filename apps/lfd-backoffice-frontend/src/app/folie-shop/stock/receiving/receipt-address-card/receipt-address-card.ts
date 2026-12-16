import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
} from '@angular/core';
import type { FolieShopReceiptView, FolieShopStockLocationView } from '@lfd/backoffice-contracts';
import { FoldButtonComponent, FoldCardComponent, FoldElementTitleComponent } from 'fold-ng';

import { PageGestures } from '../../../purchasing/data/gestures';
import { StockPlacePicker } from '../../stock-place-picker/stock-place-picker';
import { ReceiptDesk } from '../data/receipt-desk';
import { ReceiptsService } from '../data/receipts.service';

/**
 * **Où les pièces bonnes se rangent** (`plan-stock.md`, § 5.6) : l'adresse se
 * change jusqu'à la validation. Les abîmées vont en quarantaine.
 */
@Component({
  selector: 'app-receipt-address-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldButtonComponent, FoldCardComponent, FoldElementTitleComponent, StockPlacePicker],
  templateUrl: './receipt-address-card.html',
  styleUrl: './receipt-address-card.scss',
})
export class ReceiptAddressCard {
  private readonly api = inject(ReceiptsService);
  private readonly desk = inject(ReceiptDesk);
  protected readonly gestures = new PageGestures();

  readonly receipt = input.required<FolieShopReceiptView>();
  /** Les emplacements en service ; vide si leur lecture a échoué. */
  readonly locations = input.required<readonly FolieShopStockLocationView[]>();
  readonly editable = input(false);

  readonly binId = linkedSignal<string | null>(() => this.receipt().binId);
  protected readonly warehouse = computed(() =>
    this.locations().filter(({ id }) => id === this.receipt().warehouseId),
  );
  protected readonly address = computed(() => {
    const [warehouse] = this.warehouse();
    const bin = warehouse?.bins.find(({ id }) => id === this.receipt().binId);
    return warehouse === undefined || bin === undefined
      ? 'Le nom de l’adresse ne se charge pas.'
      : `${warehouse.name}, adresse ${bin.code}`;
  });
  readonly canSave = computed(
    () => this.binId() !== null && this.binId() !== this.receipt().binId && !this.gestures.busy(),
  );

  async save(): Promise<void> {
    const binId = this.binId();
    if (binId === null || !this.canSave()) {
      return;
    }
    const done = await this.gestures.run(
      'Adresse enregistrée.',
      'L’adresse n’a pas pu être changée.',
      () => this.api.changeBin(this.receipt().id, binId),
    );
    if (done) {
      await this.desk.refresh();
    }
  }
}
