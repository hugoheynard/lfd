import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { fullWidth, type SizedCode } from '../data/label-code';

/**
 * **Un code-barres en vectoriel**, à sa taille exacte, zones blanches comprises :
 * ses barres restent nettes à toute résolution d'imprimante. Muet pour un
 * lecteur d'écran : la référence est écrite à côté.
 */
@Component({
  selector: 'app-barcode-svg',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './barcode-svg.html',
  styleUrl: './barcode-svg.scss',
})
export class BarcodeSvg {
  readonly sized = input.required<SizedCode>();

  protected readonly width = computed(() => fullWidth(this.sized().code));
  protected readonly widthMm = computed(() => this.width() * this.sized().moduleMm);
  protected readonly path = computed(() => {
    const { bars, quietLeft } = this.sized().code;
    return bars
      .map(
        ({ start, width }) =>
          `M${String(quietLeft + start)} 0h${String(width)}v1h-${String(width)}z`,
      )
      .join('');
  });
}
