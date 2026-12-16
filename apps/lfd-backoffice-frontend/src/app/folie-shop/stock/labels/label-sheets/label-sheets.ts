import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { BarcodeSvg } from '../barcode-svg/barcode-svg';
import type { LabelFormat } from '../data/label-formats';
import type { LabelSheet } from '../data/label-sheet';
import { QrSvg } from '../qr-svg/qr-svg';

/**
 * **Les planches d'étiquettes**, à l'échelle 1 : ce qu'on voit est ce qui
 * s'imprime. L'écran en montre une à la fois, l'imprimante les prend toutes.
 *
 * La classe `print-sheets` dit à `styles.scss` de n'imprimer qu'elles, sans
 * marge : chaque étiquette tombe sur sa case.
 */
@Component({
  selector: 'app-label-sheets',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BarcodeSvg, QrSvg],
  templateUrl: './label-sheets.html',
  styleUrl: './label-sheets.scss',
  host: { class: 'print-sheets' },
})
export class LabelSheets {
  readonly sheets = input.required<readonly LabelSheet[]>();
  readonly format = input.required<LabelFormat>();
  /** Le rang de la planche montrée à l'écran, à partir de 0. */
  readonly shown = input(0);

  protected readonly columns = computed(
    () => `repeat(${String(this.format().columns)}, ${String(this.format().widthMm)}mm)`,
  );
}
