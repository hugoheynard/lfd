import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldDateComponent,
  FoldInputComponent,
  FoldPanelBodyComponent,
  FoldPanelFooterComponent,
  FoldPanelHeaderComponent,
  type FoldPanelDefaults,
  FoldPanelRef,
} from 'fold-ng';

import { GestureIntents, sentOnce } from '../../../shared/gesture-intents';
import { PanelGesture } from '../data/gestures';
import {
  PurchasingReferencesService,
  type WarehousesRead,
} from '../data/purchasing-references.service';
import { ShipmentsService } from '../data/shipments.service';
import { WarehouseField } from '../warehouse-field/warehouse-field';

/**
 * **Créer un conteneur** (`plan-stock.md`, § 4.4), vide : ses lignes se
 * choisissent sur sa page. Ferme sur son identifiant.
 */
@Component({
  selector: 'app-plan-shipment-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldDateComponent,
    FoldInputComponent,
    FoldPanelBodyComponent,
    FoldPanelFooterComponent,
    FoldPanelHeaderComponent,
    WarehouseField,
  ],
  templateUrl: './plan-shipment-panel.html',
  styleUrl: './plan-shipment-panel.scss',
})
export class PlanShipmentPanel {
  static readonly foldPanel: FoldPanelDefaults = { side: 'auto', width: 'md' };

  private readonly api = inject(ShipmentsService);
  private readonly references = inject(PurchasingReferencesService);
  private readonly ref = inject<FoldPanelRef<string>>(FoldPanelRef);
  private readonly intents = new GestureIntents();
  protected readonly gesture = new PanelGesture();
  protected readonly warehouses = signal<WarehousesRead | null>(null);

  /** La saisie — publique pour que la spec joue le geste sans le DOM de fold. */
  readonly reference = signal('');
  readonly carrier = signal('');
  readonly destinationId = signal<string | null>(null);
  readonly expectedArrivalOn = signal('');
  readonly canSubmit = computed(
    () => this.reference().trim() !== '' && this.destinationId() !== null && !this.gesture.busy(),
  );

  constructor() {
    void this.loadWarehouses();
  }

  async loadWarehouses(): Promise<void> {
    this.warehouses.set(null);
    this.warehouses.set(await this.references.warehouses());
  }

  protected cancel(): void {
    this.ref.close();
  }

  async submit(): Promise<void> {
    const destinationLocationId = this.destinationId();
    if (destinationLocationId === null || !this.canSubmit()) {
      return;
    }
    const payload = {
      reference: this.reference().trim(),
      carrier: this.carrier().trim() || null,
      destinationLocationId,
      expectedArrivalOn: this.expectedArrivalOn() || null,
    };
    await this.gesture.run('Le conteneur n’a pas pu être créé.', async () => {
      const { id } = await sentOnce(this.intents, 'plan-shipment', (key) =>
        this.api.plan(payload, key),
      );
      this.ref.close(id);
    });
  }
}
