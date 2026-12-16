import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldElementTitleComponent,
  FoldListboxComponent,
} from 'fold-ng';

import { blobRefusalMessage } from '../../../../shared/download/blob-refusal';
import { saveBlob } from '../../../../shared/download/save-blob';
import { finishedMonths, monthLabel } from '../data/days';
import { StockValueService } from '../data/stock-value.service';

/** Trois exercices : au-delà, un mois se relit par la période. */
const MONTHS_OFFERED = 36;

/**
 * **L'export d'un mois fini** pour la comptabilité (`plan-stock.md`, § 9.3).
 * Un mois en cours ne se propose pas : son fichier changerait encore.
 * **1 appel** par fichier.
 */
@Component({
  selector: 'app-month-export-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldElementTitleComponent,
    FoldListboxComponent,
  ],
  templateUrl: './month-export-card.html',
  styleUrl: './month-export-card.scss',
})
export class MonthExportCard {
  private readonly api = inject(StockValueService);
  readonly today = input.required<string>();

  protected readonly options = computed(() =>
    finishedMonths(this.today(), MONTHS_OFFERED).map((value) => ({
      value,
      label: monthLabel(value),
    })),
  );
  /** Le choix — public pour que la spec joue le geste sans le DOM de fold. */
  readonly month = linkedSignal(() => this.options()[0]?.value ?? '');
  protected readonly busy = signal(false);
  protected readonly refusal = signal<string | null>(null);

  async download(): Promise<void> {
    if (this.busy()) {
      return;
    }
    this.busy.set(true);
    this.refusal.set(null);
    try {
      const { blob, fileName } = await this.api.monthExport(this.month());
      saveBlob(blob, fileName);
    } catch (error) {
      this.refusal.set(await blobRefusalMessage(error));
    } finally {
      this.busy.set(false);
    }
  }
}
