import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import type { FolieShopSupplierInvoiceView } from '@lfd/backoffice-contracts';
import {
  FoldBadgeComponent,
  FoldButtonComponent,
  FoldCardComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldElementTitleComponent,
  FoldPanelHostService,
  type FoldTableColumn,
} from 'fold-ng';

import { articleName, namedSku } from '../../../stock/data/article-name';
import { ReasonPanel, type ReasonPanelData } from '../../reason-panel/reason-panel';
import { gapLabel, type GapRow, gapRows } from '../data/invoice-words';
import { SupplierInvoicesService } from '../data/supplier-invoices.service';

/**
 * **Les écarts d'une facture** (`plan-stock.md`, § 4.7) : chacun s'accepte avec
 * un motif, ou se corrige sur sa ligne. L'acceptation vaut pour l'écart tel
 * qu'on l'a lu : s'il a changé, le serveur la refuse.
 */
@Component({
  selector: 'app-invoice-gaps-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldBadgeComponent,
    FoldButtonComponent,
    FoldCardComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldElementTitleComponent,
  ],
  templateUrl: './invoice-gaps-card.html',
  styleUrl: './invoice-gaps-card.scss',
})
export class InvoiceGapsCard {
  private readonly api = inject(SupplierInvoicesService);
  private readonly panels = inject(FoldPanelHostService);

  readonly invoice = input.required<FolieShopSupplierInvoiceView>();
  readonly editable = input(false);
  /** La facture est à relire. */
  readonly changed = output();

  protected readonly rowKey = (row: GapRow): string => row.key;
  protected readonly rows = computed(() => gapRows(this.invoice()));
  protected readonly columns = computed<readonly FoldTableColumn<GapRow>[]>(() => [
    { key: 'sku', label: 'Référence', value: ({ line }) => line.sku },
    { key: 'name', label: 'Article', value: ({ line }) => articleName(line.article) },
    { key: 'order', label: 'Commande', value: ({ line }) => line.orderReference },
    { key: 'gap', label: 'Écart', value: ({ gap }) => gapLabel(gap, this.invoice()) },
    { key: 'state', label: 'Décision' },
    ...(this.editable() ? [{ key: 'actions', label: 'Actions' }] : []),
  ]);

  /** Typage du gabarit : `let-row` d'une cellule fold n'est pas typé. */
  protected rowOf(row: GapRow): GapRow {
    return row;
  }

  async accept({ line, gap }: GapRow): Promise<void> {
    const invoice = this.invoice();
    const price = gap.kind === 'price';
    await this.panels.open<ReasonPanelData, true>(ReasonPanel, {
      data: {
        title: 'Accepter l’écart',
        subtitle: `${namedSku(line.sku, line.article)}, commande ${line.orderReference}`,
        explanation: `${gapLabel(gap, invoice)}.${price ? ' La différence changera la valeur du stock quand vous validerez la facture.' : ''} S’il change avant la validation, il sera à accepter de nouveau.`,
        label: 'Pourquoi vous l’acceptez',
        action: 'Accepter l’écart',
        fallback: 'L’écart n’a pas pu être accepté.',
        send: (reason) =>
          this.api.acceptGap(invoice.id, line.orderItemId, {
            kind: gap.kind,
            pieces: gap.pieces,
            reason,
          }),
      },
    }).closed;
    // Même refusé : l'écart a pu changer depuis qu'on l'a lu.
    this.changed.emit();
  }
}
