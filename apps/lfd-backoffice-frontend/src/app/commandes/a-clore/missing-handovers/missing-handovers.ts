import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  FoldBadgeComponent,
  FoldButtonComponent,
  FoldDataTableCellDirective,
  FoldDataTableComponent,
  FoldElementTitleComponent,
  FoldLinkComponent,
  FoldPanelHostService,
  type FoldTableColumn,
} from 'fold-ng';

import { day, euros } from '../../../comptabilite/invoice-dossier-format';
import { CompanyCell } from '../../../shared/company-cell/company-cell';
import { openOrderSheet } from '../../rattrapages/order-sheet-panel/open-order-sheet';
import { missingSentence, type MissingHandoverLine } from './missing-handovers.logic';

const COLUMNS: readonly FoldTableColumn[] = [
  { key: 'day', label: 'Pour le' },
  { key: 'client', label: 'Client' },
  { key: 'order', label: 'Bon' },
  { key: 'total', label: 'Total HT', numeric: true },
  { key: 'state', label: 'État' },
  { key: 'action', label: '' },
];

/**
 * **Les bons pas encore constatés**, sous les factures qu'on pointe (décidé par
 * Hugo le 2026-12-28) : sans retrait ni livraison enregistrés, un bon n'entre
 * dans aucune facture, et rien ne le dirait ici. On les signale ; le geste vit
 * dans « À constater », où chaque ligne mène, le client déjà cherché.
 */
@Component({
  selector: 'app-missing-handovers',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CompanyCell,
    FoldBadgeComponent,
    FoldButtonComponent,
    FoldDataTableCellDirective,
    FoldDataTableComponent,
    FoldElementTitleComponent,
    FoldLinkComponent,
    RouterLink,
  ],
  templateUrl: './missing-handovers.html',
})
export class MissingHandovers {
  readonly lines = input.required<readonly MissingHandoverLine[]>();
  /** Relit la page après la fiche d'une commande : un geste a pu y être fait. */
  readonly reload = input.required<() => Promise<void>>();

  private readonly panels = inject(FoldPanelHostService);

  protected readonly columns = COLUMNS;
  protected readonly sentence = computed(() => missingSentence(this.lines()));
  protected readonly rowKey = (line: MissingHandoverLine): string => line.orderId;

  // Le contexte d'un `foldCell` n'est pas typé : on entre par une méthode qui
  // rend la ligne typée.
  protected of(line: MissingHandoverLine): MissingHandoverLine {
    return line;
  }
  protected dayOf(line: MissingHandoverLine): string {
    return day(line.order.serviceDay);
  }
  protected totalOf(line: MissingHandoverLine): string {
    return euros(line.order.totalHtCents);
  }

  protected async openOrder(orderId: string): Promise<void> {
    await openOrderSheet(this.panels, orderId);
    await this.reload()();
  }
}
