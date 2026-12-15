import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import type { FolieShopShipmentView } from '@lfd/backoffice-contracts';
import {
  FoldBadgeComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldElementTitleComponent,
  FoldFieldComponent,
  FoldFieldListComponent,
} from 'fold-ng';

import { parisToday } from '../../../shared/paris-today';
import { expectedDayLabel } from '../../stock/data/incoming-stock';
import { PageGestures } from '../data/gestures';
import { isOnTheWay, SHIPMENT_STATUS_LABELS } from '../data/shipment-words';
import { ShipmentsService } from '../data/shipments.service';
import { DayForm } from '../day-form/day-form';

/**
 * **Les dates d'un conteneur** (`plan-stock.md`, § 4.4). Le départ et
 * l'arrivée se constatent, jamais à venir ; redits, ils corrigent le jour.
 */
@Component({
  selector: 'app-shipment-dates-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldBadgeComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldElementTitleComponent,
    FoldFieldComponent,
    FoldFieldListComponent,
    DayForm,
  ],
  templateUrl: './shipment-dates-card.html',
  styleUrl: './shipment-dates-card.scss',
})
export class ShipmentDatesCard {
  private readonly api = inject(ShipmentsService);
  protected readonly gestures = new PageGestures();
  protected readonly today = parisToday();

  readonly shipment = input.required<FolieShopShipmentView>();
  readonly canWrite = input(false);
  /** Le conteneur est à relire. */
  readonly changed = output();

  protected readonly statusLabel = computed(() => SHIPMENT_STATUS_LABELS[this.shipment().status]);
  protected readonly onTheWay = computed(
    () => this.canWrite() && isOnTheWay(this.shipment().status),
  );
  protected readonly arrivable = computed(() => {
    const { status } = this.shipment();
    return this.canWrite() && (status === 'in_transit' || status === 'arrived');
  });

  protected dayOf(day: string | null): string {
    return day === null ? '' : expectedDayLabel(day);
  }

  async changeExpectedArrival(day: string): Promise<void> {
    await this.play('Arrivée prévue enregistrée.', 'La date n’a pas pu être enregistrée.', () =>
      this.api.changeExpectedArrival(this.shipment().id, day),
    );
  }

  async depart(day: string): Promise<void> {
    await this.play('Départ enregistré.', 'Le départ n’a pas pu être enregistré.', () =>
      this.api.depart(this.shipment().id, day),
    );
  }

  async arrive(day: string): Promise<void> {
    await this.play('Arrivée enregistrée.', 'L’arrivée n’a pas pu être enregistrée.', () =>
      this.api.arrive(this.shipment().id, day),
    );
  }

  private async play(
    success: string,
    fallback: string,
    gesture: () => Promise<void>,
  ): Promise<void> {
    if (await this.gestures.run(success, fallback, gesture)) {
      this.changed.emit();
    }
  }
}
