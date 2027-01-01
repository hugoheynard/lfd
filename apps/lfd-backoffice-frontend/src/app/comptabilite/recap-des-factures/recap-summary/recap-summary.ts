import { Component, computed, input } from '@angular/core';
import type { InvoiceRecapSummaryView } from '@lfd/backoffice-contracts';
import { FoldCardComponent } from 'fold-ng';

import { euros } from '../../invoice-dossier-format';
import { compactLabel, piecesLine, settledShare, shareBars } from './recap-summary-wording';

/**
 * **Les chiffres du mois** : pièces, net, encaissé, impayé, et la répartition
 * par moyen de paiement. Tout vient du serveur et porte sur le mois entier :
 * les filtres de la liste n'y touchent pas.
 */
@Component({
  selector: 'app-recap-summary',
  imports: [FoldCardComponent],
  templateUrl: './recap-summary.html',
  styleUrl: './recap-summary.scss',
})
export class RecapSummary {
  readonly summary = input.required<InvoiceRecapSummaryView>();
  /** Au téléphone : le net en grand, puis les pièces et l'impayé sur une ligne. */
  readonly compact = input(false);

  protected readonly euros = euros;
  protected readonly compactLabel = compactLabel;
  protected readonly pieceCount = computed(
    () => this.summary().invoiceCount + this.summary().creditNoteCount,
  );
  protected readonly pieces = computed(() => piecesLine(this.summary()));
  protected readonly settled = computed(() => settledShare(this.summary()));
  protected readonly unpaid = computed(() => {
    const count = this.summary().unpaidCount;
    if (count === 0) return 'aucune facture';
    return `${String(count)} facture${count > 1 ? 's' : ''}`;
  });
  protected readonly shares = computed(() => shareBars(this.summary()));
  protected readonly bars = computed(() => this.shares().filter(({ percent }) => percent !== null));
  protected readonly barLabel = computed(() =>
    this.bars()
      .map(({ label, percent }) => `${label} ${percent ?? ''}`)
      .join(', '),
  );
}
