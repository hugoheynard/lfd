import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  output,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import type { FolieShopShipmentLineView, FolieShopShipmentView } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCardComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldElementTitleComponent,
  FoldEmptyStateComponent,
  FoldIconComponent,
  FoldNumberInputComponent,
  FoldPanelHostService,
  type FoldTableColumn,
} from 'fold-ng';

import { articleName } from '../../stock/data/article-name';
import { PageGestures } from '../data/gestures';
import { piecesLabel } from '../data/order-words';
import { isOnTheWay } from '../data/shipment-words';
import { ShipmentsService } from '../data/shipments.service';
import {
  FillShipmentPanel,
  type FillShipmentPanelData,
} from '../fill-shipment-panel/fill-shipment-panel';

const COLUMNS: readonly FoldTableColumn<FolieShopShipmentLineView>[] = [
  { key: 'sku', label: 'Référence', value: (row) => row.sku },
  { key: 'name', label: 'Article', value: (row) => articleName(row.article) },
  { key: 'order', label: 'Commande' },
  { key: 'pieces', label: 'Pièces', numeric: true },
];

/**
 * **Le contenu d'un conteneur** (`plan-stock.md`, § 4.4). Il se corrige
 * jusqu'à l'arrivée, donc aussi en route : la liste de colisage arrive
 * souvent après le départ.
 */
@Component({
  selector: 'app-shipment-lines-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCardComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldElementTitleComponent,
    FoldEmptyStateComponent,
    FoldIconComponent,
    FoldNumberInputComponent,
    RouterLink,
  ],
  templateUrl: './shipment-lines-card.html',
  styleUrl: './shipment-lines-card.scss',
})
export class ShipmentLinesCard {
  private readonly api = inject(ShipmentsService);
  private readonly panels = inject(FoldPanelHostService);
  protected readonly gestures = new PageGestures();

  readonly shipment = input.required<FolieShopShipmentView>();
  readonly canWrite = input(false);
  /** Le conteneur est à relire. */
  readonly changed = output();

  protected readonly rowKey = (row: FolieShopShipmentLineView): string => row.orderItemId;
  protected readonly total = computed(() => piecesLabel(this.shipment().pieces));
  protected readonly editable = computed(
    () => this.canWrite() && isOnTheWay(this.shipment().status),
  );
  protected readonly columns = computed(() =>
    this.editable() ? [...COLUMNS, { key: 'actions', label: 'Actions' }] : COLUMNS,
  );
  /** Les quantités saisies, par article ; relire le conteneur les oublie. */
  private readonly typed = linkedSignal<FolieShopShipmentView, ReadonlyMap<string, number | null>>({
    source: this.shipment,
    computation: () => new Map<string, number | null>(),
  });

  /** Les quantités qui changent ; `null` si l'une est vidée. */
  private readonly changes = computed<readonly (readonly [string, number])[] | null>(() => {
    const changes: (readonly [string, number])[] = [];
    for (const { orderItemId, pieces } of this.shipment().lines) {
      const typed = this.typed().get(orderItemId);
      if (typed === null) {
        return null;
      }
      if (typed !== undefined && typed !== pieces) {
        changes.push([orderItemId, typed]);
      }
    }
    return changes;
  });
  readonly canSave = computed(() => (this.changes()?.length ?? 0) > 0 && !this.gestures.busy());

  /** Typage du gabarit : `let-row` d'une cellule fold n'est pas typé. */
  protected lineOf(row: FolieShopShipmentLineView): FolieShopShipmentLineView {
    return row;
  }

  protected piecesOf(line: FolieShopShipmentLineView): number | null {
    const typed = this.typed().get(line.orderItemId);
    return typed === undefined ? line.pieces : typed;
  }

  type(orderItemId: string, pieces: number | null): void {
    this.typed.update((typed) => new Map(typed).set(orderItemId, pieces));
  }

  /** Une ligne après l'autre ; un refus arrête là, et le conteneur se relit avec ce qui est passé. */
  async save(): Promise<void> {
    const changes = this.changes();
    if (changes === null || !this.canSave()) {
      return;
    }
    const { id } = this.shipment();
    await this.gestures.run(
      'Quantités enregistrées.',
      'La quantité n’a pas pu être enregistrée.',
      async () => {
        for (const [orderItemId, pieces] of changes) {
          await this.api.setLine(id, orderItemId, pieces);
        }
      },
    );
    this.changed.emit();
  }

  async remove({ orderItemId }: FolieShopShipmentLineView): Promise<void> {
    const done = await this.gestures.run(
      'Article retiré du conteneur.',
      'L’article n’a pas pu être retiré.',
      () => this.api.removeLine(this.shipment().id, orderItemId),
    );
    if (done) {
      this.changed.emit();
    }
  }

  /** Le panneau peut avoir écrit avant un refus : le conteneur se relit toujours. */
  protected async fill(): Promise<void> {
    const { id: shipmentId, reference, lines } = this.shipment();
    await this.panels.open<FillShipmentPanelData>(FillShipmentPanel, {
      data: { shipmentId, reference, lines },
    }).closed;
    this.changed.emit();
  }
}
