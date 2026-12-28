import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { FolieEventReportTally, FolieEventReportView } from '@lfd/backoffice-contracts';
import { formatCents } from '@lfd/b2b-ui/order';
import {
  FoldCardComponent,
  FoldDataTableComponent,
  FoldElementTitleComponent,
  type FoldTableColumn,
} from 'fold-ng';

/** Les billets d'une origine. */
interface TicketsRow extends FolieEventReportTally {
  readonly label: string;
}

const COLUMNS: readonly FoldTableColumn<TicketsRow>[] = [
  { key: 'label', label: 'Billets', value: (row) => row.label },
  { key: 'issued', label: 'Émis', numeric: true, value: (row) => row.issued },
  { key: 'standing', label: 'Valables', numeric: true, value: (row) => row.standing },
  { key: 'used', label: 'Entrés', numeric: true, value: (row) => row.used },
  { key: 'cancelled', label: 'Annulés', numeric: true, value: (row) => row.cancelled },
  { key: 'value', label: 'Valeur', numeric: true, value: (row) => formatCents(row.valueCents) },
];

/**
 * **Les billets du bilan**, par origine. Un billet reporté se compte une fois ;
 * les réémis, les revendus et les remboursés se disent donc à part, hors du tableau.
 */
@Component({
  selector: 'app-fe-report-tickets-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldCardComponent, FoldDataTableComponent, FoldElementTitleComponent],
  templateUrl: './report-tickets-card.html',
  styleUrl: './report-tickets-card.scss',
})
export class ReportTicketsCard {
  readonly tickets = input.required<FolieEventReportView['tickets']>();

  protected readonly columns = COLUMNS;
  protected readonly rowKey = (row: TicketsRow): string => row.label;
  protected readonly rows = computed((): readonly TicketsRow[] => {
    const { sold, offered, free } = this.tickets();
    return [
      { label: 'Vendus', ...sold },
      { label: 'Offerts', ...offered },
      { label: 'Gratuits', ...free },
    ];
  });
  protected readonly reissued = computed(() => {
    const count = this.tickets().reissued;
    return count > 1
      ? `${String(count)} billets réémis après un report : ils remplacent les billets d’avant et ne s’ajoutent pas aux émis.`
      : '1 billet réémis après un report : il remplace le billet d’avant et ne s’ajoute pas aux émis.';
  });
  /** La place compte une fois : ce qui a changé de mains se dit à part, et n'ajoute rien à la recette. */
  protected readonly resold = computed(() => {
    const { count, soldCents, dueCents } = this.tickets().resold;
    const what = count > 1 ? `${String(count)} billets revendus` : '1 billet revendu';
    return `${what} d’un client à un autre : ${formatCents(soldCents)} payés par les acheteurs, ${formatCents(dueCents)} pour les vendeurs. La recette les compte déjà.`;
  });
  protected readonly refunded = computed(() => {
    const count = this.tickets().refunded;
    return count > 1
      ? `${String(count)} billets dont le remboursement est décidé.`
      : '1 billet dont le remboursement est décidé.';
  });
}
