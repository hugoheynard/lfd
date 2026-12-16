import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { ClosureBalanceView } from '@lfd/backoffice-contracts';
import { FoldCardComponent, FoldElementTitleComponent, FoldIconComponent } from 'fold-ng';

import { euros } from '../../invoice-dossier-format';
import { caseLabel, invoiceCountLabel, isMissing } from './closure-balance-wording';

/**
 * **Le bilan d'une clôture** (demandé par Hugo le 2026-12-15) : le total
 * facturé, ce qui rentre, ce qui ne rentre pas et pourquoi. Chaque facture est
 * dans une seule case, que le serveur a choisie ; rien n'est additionné ici.
 */
@Component({
  selector: 'app-closure-balance',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldCardComponent, FoldElementTitleComponent, FoldIconComponent, RouterLink],
  templateUrl: './closure-balance.html',
  styleUrl: './closure-balance.scss',
})
export class ClosureBalance {
  readonly balance = input.required<ClosureBalanceView>();

  protected readonly euros = euros;
  protected readonly countLabel = invoiceCountLabel;

  protected readonly title = computed(() =>
    this.balance().forecastCents > 0 ? 'Bilan prévu de la clôture' : 'Bilan de la clôture',
  );
  protected readonly groups = computed(() => {
    const cases = this.balance().cases.map((entry) => ({
      ...entry,
      key: `${entry.name}:${entry.reason ?? ''}`,
      label: caseLabel(entry),
      missing: isMissing(entry),
    }));
    return [
      { key: 'in', title: 'Ce qui rentre', cases: cases.filter((entry) => !entry.missing) },
      { key: 'out', title: 'Ce qui ne rentre pas', cases: cases.filter((entry) => entry.missing) },
    ].filter((group) => group.cases.length > 0);
  });
}
