import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import type { SizedQr } from '../data/label-qr';

/**
 * **Le QR d'une étiquette**, en vectoriel et à sa taille exacte, zone blanche
 * comprise. Muet pour un lecteur d'écran : la référence est écrite à côté.
 */
@Component({
  selector: 'app-qr-svg',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './qr-svg.html',
  styleUrl: './qr-svg.scss',
})
export class QrSvg {
  readonly sized = input.required<SizedQr>();

  protected readonly sideMm = computed(() => this.sized().dim * this.sized().moduleMm);
}
