import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  output,
} from '@angular/core';
import type { FolieShopShipmentView } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCardComponent,
  FoldElementTitleComponent,
  FoldFieldComponent,
  FoldFieldListComponent,
  FoldInputComponent,
} from 'fold-ng';

import { PageGestures } from '../data/gestures';
import { warehouseName, type WarehousesRead } from '../data/purchasing-references.service';
import { isNotReceived, isOnTheWay } from '../data/shipment-words';
import { ShipmentsService } from '../data/shipments.service';
import { WarehouseField } from '../warehouse-field/warehouse-field';

/**
 * **La référence, le transporteur et la destination** d'un conteneur
 * (`plan-stock.md`, § 4.4). Les deux premiers se corrigent jusqu'à la
 * réception, la destination jusqu'à l'arrivée.
 */
@Component({
  selector: 'app-shipment-details-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCardComponent,
    FoldElementTitleComponent,
    FoldFieldComponent,
    FoldFieldListComponent,
    FoldInputComponent,
    WarehouseField,
  ],
  templateUrl: './shipment-details-card.html',
  styleUrl: './shipment-details-card.scss',
})
export class ShipmentDetailsCard {
  private readonly api = inject(ShipmentsService);
  protected readonly gestures = new PageGestures();

  readonly shipment = input.required<FolieShopShipmentView>();
  readonly warehouses = input.required<WarehousesRead | null>();
  readonly canWrite = input(false);
  /** Le conteneur est à relire. */
  readonly changed = output();
  readonly retryWarehouses = output();

  /** La saisie — publique pour que la spec joue le geste sans le DOM de fold. */
  readonly reference = linkedSignal(() => this.shipment().reference);
  readonly carrier = linkedSignal(() => this.shipment().carrier ?? '');
  readonly destinationId = linkedSignal<string | null>(() => this.shipment().destinationLocationId);

  protected readonly detailsOpen = computed(
    () => this.canWrite() && isNotReceived(this.shipment().status),
  );
  protected readonly destinationOpen = computed(
    () => this.canWrite() && isOnTheWay(this.shipment().status),
  );
  protected readonly warehouse = computed(() =>
    warehouseName(this.warehouses() ?? { state: 'failed' }, this.shipment().destinationLocationId),
  );
  private readonly details = computed(() => ({
    reference: this.reference().trim(),
    carrier: this.carrier().trim() || null,
  }));
  private readonly detailsChanged = computed(() => {
    const { reference, carrier } = this.details();
    return reference !== this.shipment().reference || carrier !== this.shipment().carrier;
  });
  /** La nouvelle destination, ou `null` si elle n'a pas changé. */
  private readonly newDestination = computed(() => {
    const id = this.destinationId();
    return id === this.shipment().destinationLocationId ? null : id;
  });
  readonly canSave = computed(
    () =>
      this.details().reference !== '' &&
      (this.detailsChanged() || this.newDestination() !== null) &&
      !this.gestures.busy(),
  );

  /** Deux routes : seul ce qui a changé part, et le conteneur se relit même après un refus. */
  async save(): Promise<void> {
    if (!this.canSave()) {
      return;
    }
    const { id } = this.shipment();
    const details = this.detailsChanged() ? this.details() : null;
    const destination = this.newDestination();
    await this.gestures.run(
      'Conteneur enregistré.',
      'Le conteneur n’a pas pu être enregistré.',
      async () => {
        if (details !== null) {
          await this.api.changeDetails(id, details);
        }
        if (destination !== null) {
          await this.api.changeDestination(id, destination);
        }
      },
    );
    this.changed.emit();
  }
}
