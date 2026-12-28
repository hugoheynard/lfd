import { Component, input } from '@angular/core';
import type { EventLineView } from '@lfd/backoffice-contracts';
import { saleQuantityLabel } from '@lfd/b2b-ui/catalog';
import { FoldDataTableComponent, type FoldTableColumn } from 'fold-ng';

function quantityLabel({ quantity, saleUnit, unit }: EventLineView): string {
  const amount = saleQuantityLabel(quantity, saleUnit ?? undefined);
  return unit === null ? amount : `${amount} ${unit}`;
}

const COLUMNS: readonly FoldTableColumn<EventLineView>[] = [
  { key: 'section', label: 'Rubrique', value: (line) => line.section ?? '' },
  { key: 'label', label: 'Produit', value: (line) => line.label },
  { key: 'quantity', label: 'Quantité', value: quantityLabel },
  { key: 'note', label: 'Précision', value: (line) => line.note ?? '' },
  {
    key: 'supplier',
    label: 'Fournisseur',
    value: (line) => line.supplierName ?? 'Sans fournisseur',
  },
  { key: 'incomplete', label: 'État', value: (line) => (line.incomplete ? 'À compléter' : '') },
];

/** **Les lignes enregistrées, en lecture seule.** */
@Component({
  selector: 'app-event-lines-table',
  imports: [FoldDataTableComponent],
  templateUrl: './event-lines-table.html',
})
export class EventLinesTable {
  readonly lines = input.required<readonly EventLineView[]>();

  protected readonly columns = COLUMNS;
  protected readonly rowKey = (line: EventLineView): string => line.id;
}
