import { Component, computed, input, output } from '@angular/core';
import type { InvoiceRecapRowView } from '@lfd/backoffice-contracts';
import { FoldBadgeComponent, FoldButtonComponent, FoldIconComponent } from 'fold-ng';

import { day, euros } from '../../invoice-dossier-format';
import { byDay, shortLine } from '../recap-mobile';
import { settlementBadge } from '../recap-wording';

/**
 * **Les pièces au téléphone** : une carte par pièce, groupées par jour
 * d'émission. Toucher une carte l'ouvre ; en mode sélection, la coche. Une
 * pièce sans PDF ne se coche pas : le zip entier serait refusé.
 */
@Component({
  selector: 'app-recap-day-list',
  imports: [FoldBadgeComponent, FoldButtonComponent, FoldIconComponent],
  templateUrl: './recap-day-list.html',
  styleUrl: './recap-day-list.scss',
})
export class RecapDayList {
  readonly rows = input.required<readonly InvoiceRecapRowView[]>();
  /** « 14 factures · 4 202,85 € ». */
  readonly total = input.required<string>();
  readonly selecting = input(false);
  readonly selected = input<ReadonlySet<string>>(new Set());
  readonly openRow = output<InvoiceRecapRowView>();
  readonly toggleRow = output<InvoiceRecapRowView>();
  readonly selectingChange = output<boolean>();

  protected readonly groups = computed(() => byDay(this.rows()));
  protected readonly day = day;
  protected readonly euros = euros;
  protected readonly shortLine = shortLine;
  protected readonly badge = settlementBadge;

  /** Safari ne donne pas le focus au bouton qu'on touche ; le panneau doit savoir où le rendre. */
  protected tap(row: InvoiceRecapRowView, card: HTMLElement): void {
    card.focus({ preventScroll: true });
    if (this.selecting()) this.toggleRow.emit(row);
    else this.openRow.emit(row);
  }
}
