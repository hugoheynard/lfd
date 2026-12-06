import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { ProductionDayResupply } from '@lfd/backoffice-contracts';
import { pieceTally } from '@lfd/money';

import { SaleQuantityPipe } from '../../../../shared/sale-quantity/sale-quantity.pipe';
import { resupplySheetTitle } from '../resupply-sheets';

/**
 * **Le bon de réassort** (R3d-bis, Hugo 2026-10-21) — l'aperçu à l'écran de
 * la page que le PDF du dossier imprime pour chaque réassort, à la suite des
 * bons de commande : le point, ses lignes, ses quantités. Sans prix, sans QR —
 * un réassort n'a pas de client, et la fiche du Village se tient au colisage.
 */
@Component({
  selector: 'app-bon-reassort',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [SaleQuantityPipe],
  templateUrl: './bon-reassort.html',
  styleUrl: './bon-reassort.scss',
})
export class BonReassort {
  readonly resupply = input.required<ProductionDayResupply>();
  /** Son rang dans la pile des réassorts : le trou se voit. */
  readonly rank = input.required<number>();
  readonly total = input.required<number>();
  readonly dayLabel = input.required<string>();

  protected readonly title = computed(() => resupplySheetTitle(this.resupply()));
  /**
   * Une ligne au poids compte pour une pièce, ses grammes écrits sur sa ligne —
   * la règle du bon PDF (lot L2b-2, validée par Hugo le 2026-11-02).
   */
  protected readonly pieces = computed(() =>
    this.resupply().lines.reduce(
      (sum, line) => sum + pieceTally({ amount: line.quantity, unit: line.saleUnit }),
      0,
    ),
  );
}
