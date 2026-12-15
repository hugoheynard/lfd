import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import type { FolieShopTransferView } from '@lfd/backoffice-contracts';
import {
  FoldBadgeComponent,
  FoldCardComponent,
  FoldElementTitleComponent,
  FoldFieldComponent,
  FoldFieldListComponent,
} from 'fold-ng';

import { factWhen } from '../../../../shared/journal/units';
import { DayForm } from '../../../purchasing/day-form/day-form';
import { PageGestures } from '../../../purchasing/data/gestures';
import { expectedDayLabel } from '../../data/incoming-stock';
import { LOCATION_KIND_LABELS } from '../../data/stock-places';
import { TransferDesk } from '../data/transfer-desk';
import { TRANSFER_STATUS_LABELS, TRANSFER_STATUS_TONES } from '../data/transfer-words';
import { TransfersService } from '../data/transfers.service';

/**
 * **Le trajet et les dates d'un transfert** (`plan-stock.md`, § 5.7). Le jour
 * d'arrivée prévu se corrige jusqu'à la réception ; le trajet, jamais.
 */
@Component({
  selector: 'app-transfer-summary-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DayForm,
    FoldBadgeComponent,
    FoldCardComponent,
    FoldElementTitleComponent,
    FoldFieldComponent,
    FoldFieldListComponent,
  ],
  templateUrl: './transfer-summary-card.html',
  styleUrl: './transfer-summary-card.scss',
})
export class TransferSummaryCard {
  private readonly api = inject(TransfersService);
  private readonly desk = inject(TransferDesk);
  protected readonly gestures = new PageGestures();

  readonly transfer = input.required<FolieShopTransferView>();
  /** La personne peut écrire. */
  readonly editable = input(false);

  protected readonly statusLabel = computed(() => TRANSFER_STATUS_LABELS[this.transfer().status]);
  protected readonly statusTone = computed(() => TRANSFER_STATUS_TONES[this.transfer().status]);
  protected readonly originKind = computed(() => LOCATION_KIND_LABELS[this.transfer().origin.kind]);
  protected readonly destinationKind = computed(
    () => LOCATION_KIND_LABELS[this.transfer().destination.kind],
  );
  protected readonly expected = computed(() => {
    const day = this.transfer().expectedArrivalOn;
    return day === null ? null : expectedDayLabel(day);
  });
  /** Ce qui s'est passé, dans l'ordre. */
  protected readonly events = computed(() => {
    const { draftedAt, preparedAt, shippedAt, receivedAt, cancelledAt } = this.transfer();
    return [
      { label: 'Créé le', at: draftedAt },
      { label: 'Préparé le', at: preparedAt },
      { label: 'Expédié le', at: shippedAt },
      { label: 'Réceptionné le', at: receivedAt },
      { label: 'Annulé le', at: cancelledAt },
    ].flatMap(({ label, at }) => (at === null ? [] : [{ label, when: factWhen(at) }]));
  });
  protected readonly canChangeDay = computed(
    () => this.editable() && ['draft', 'prepared', 'shipped'].includes(this.transfer().status),
  );

  async changeDay(day: string): Promise<void> {
    const done = await this.gestures.run(
      'Jour d’arrivée prévu enregistré.',
      'Le jour prévu n’a pas pu être enregistré.',
      () => this.api.changeArrival(this.transfer().id, day),
    );
    if (done) {
      await this.desk.refresh();
    }
  }
}
