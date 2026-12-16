import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import type {
  FolieShopSupplierReturnLineView,
  FolieShopSupplierReturnView,
} from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldCardComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldIconComponent,
  type FoldTableColumn,
} from 'fold-ng';

import { PermissionsStore } from '../../../../auth/permissions.store';
import { articleName } from '../../../stock/data/article-name';
import { PageGestures } from '../../data/gestures';
import { piecesLabel } from '../../data/order-words';
import { RETURN_REASON_LABELS, returnLineKey } from '../data/return-words';
import { SupplierReturnsService } from '../data/supplier-returns.service';
import { ReturnLineForm } from '../return-line-form/return-line-form';

type Line = FolieShopSupplierReturnLineView;

const COLUMNS: readonly FoldTableColumn<Line>[] = [
  { key: 'sku', label: 'Référence', value: (line) => line.sku },
  { key: 'name', label: 'Article', value: (line) => articleName(line.article) },
  { key: 'location', label: 'Emplacement', value: (line) => line.locationName },
  { key: 'bin', label: 'Adresse', value: (line) => line.binCode },
  { key: 'pieces', label: 'Pièces', numeric: true, value: (line) => line.pieces },
  { key: 'reason', label: 'Motif', value: (line) => RETURN_REASON_LABELS[line.reason] },
];

/**
 * **Les pièces d'un retour** (`plan-stock.md`, § 4.8), adresse par adresse.
 * Elles s'ajoutent et se retirent tant qu'il n'est pas expédié. Un brouillon ne
 * réserve rien : ses pièces peuvent encore partir ailleurs.
 */
@Component({
  selector: 'app-return-lines-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldCardComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
    ReturnLineForm,
  ],
  templateUrl: './return-lines-card.html',
  styleUrl: './return-lines-card.scss',
})
export class ReturnLinesCard {
  private readonly api = inject(SupplierReturnsService);
  private readonly permissions = inject(PermissionsStore);
  protected readonly gestures = new PageGestures();

  readonly supplierReturn = input.required<FolieShopSupplierReturnView>();
  readonly editable = input(false);
  /** Le retour est à relire. */
  readonly changed = output();

  protected readonly rowKey = returnLineKey;
  protected readonly columns = computed(() =>
    this.editable() ? [...COLUMNS, { key: 'actions', label: 'Actions' }] : COLUMNS,
  );
  protected readonly subtitle = computed(() =>
    this.editable()
      ? `${piecesLabel(this.supplierReturn().pieces)}. Elles restent au stock jusqu’à l’expédition, et rien ne les réserve.`
      : piecesLabel(this.supplierReturn().pieces),
  );
  protected readonly canReadStock = computed(() => this.permissions.can('folie_shop_stock:read'));

  /** Typage du gabarit : `let-row` d'une cellule fold n'est pas typé. */
  protected lineOf(line: Line): Line {
    return line;
  }

  async remove({ sku, locationId, binId }: Line): Promise<void> {
    const done = await this.gestures.run(
      'Ligne retirée.',
      'La ligne n’a pas pu être retirée.',
      () => this.api.removeLine(this.supplierReturn().id, { sku, locationId, binId }),
    );
    if (done) {
      this.changed.emit();
    }
  }
}
