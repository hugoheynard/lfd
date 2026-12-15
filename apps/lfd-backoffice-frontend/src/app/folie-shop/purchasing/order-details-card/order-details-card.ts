import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  output,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import type { FolieShopPurchaseOrderView } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCardComponent,
  FoldDateComponent,
  FoldElementTitleComponent,
  FoldFieldComponent,
  FoldFieldListComponent,
  FoldInputComponent,
} from 'fold-ng';

import { expectedDayLabel } from '../../stock/data/incoming-stock';
import { PageGestures } from '../data/gestures';
import { ORDER_STATUS_LABELS } from '../data/order-words';
import { PurchaseOrdersService } from '../data/purchase-orders.service';

/**
 * **À qui, où et pour quand** (`plan-stock.md`, § 4.3). La date estimée et la
 * référence du fournisseur se corrigent tant que la commande est ouverte ; le
 * fournisseur, l'entrepôt et la devise sont ceux du brouillon.
 */
@Component({
  selector: 'app-order-details-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCardComponent,
    FoldDateComponent,
    FoldElementTitleComponent,
    FoldFieldComponent,
    FoldFieldListComponent,
    FoldInputComponent,
    RouterLink,
  ],
  templateUrl: './order-details-card.html',
  styleUrl: './order-details-card.scss',
})
export class OrderDetailsCard {
  private readonly api = inject(PurchaseOrdersService);
  protected readonly gestures = new PageGestures();

  readonly order = input.required<FolieShopPurchaseOrderView>();
  readonly warehouse = input.required<string>();
  readonly canWrite = input(false);
  /** La commande est à relire. */
  readonly changed = output();

  /** La saisie — publique pour que la spec joue le geste sans le DOM de fold. */
  readonly estimatedArrivalOn = linkedSignal(() => this.order().estimatedArrivalOn);
  readonly supplierReference = linkedSignal(() => this.order().supplierReference ?? '');

  protected readonly statusLabel = computed(() => ORDER_STATUS_LABELS[this.order().status]);
  protected readonly arrival = computed(() => expectedDayLabel(this.order().estimatedArrivalOn));
  protected readonly editable = computed(() => {
    const { status } = this.order();
    return this.canWrite() && (status === 'draft' || status === 'placed');
  });
  private readonly newReference = computed(() => this.supplierReference().trim() || null);
  private readonly arrivalChanged = computed(
    () => this.estimatedArrivalOn() !== this.order().estimatedArrivalOn,
  );
  private readonly referenceChanged = computed(
    () => this.newReference() !== this.order().supplierReference,
  );
  readonly canSave = computed(
    () =>
      this.estimatedArrivalOn() !== '' &&
      (this.arrivalChanged() || this.referenceChanged()) &&
      !this.gestures.busy(),
  );

  /** Deux routes : seul ce qui a changé part, et la commande se relit même après un refus. */
  async save(): Promise<void> {
    if (!this.canSave()) {
      return;
    }
    const { id } = this.order();
    const [arrival, arrivalChanged] = [this.estimatedArrivalOn(), this.arrivalChanged()];
    const [reference, referenceChanged] = [this.newReference(), this.referenceChanged()];
    await this.gestures.run(
      'Commande enregistrée.',
      'La commande n’a pas pu être enregistrée.',
      async () => {
        if (arrivalChanged) {
          await this.api.changeEstimatedArrival(id, arrival);
        }
        if (referenceChanged) {
          await this.api.changeSupplierReference(id, reference);
        }
      },
    );
    this.changed.emit();
  }
}
