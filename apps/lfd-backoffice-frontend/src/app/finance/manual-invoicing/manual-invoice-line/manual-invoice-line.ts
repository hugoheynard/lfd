import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import type { ManualInvoiceArticleView } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldComboboxComponent,
  FoldInputComponent,
  FoldListboxComponent,
} from 'fold-ng';

import { ratePercent } from '../../../comptabilite/invoice-dossier-format';
import { millicentsField } from '../../../commercial/tarification/grille/price-field';
import type { DraftDiscountKind, DraftLine, DraftUnit } from '../manual-invoice-draft';
import { LINE_DISCOUNT_OPTIONS, UNIT_OPTIONS } from '../manual-invoice-format';

/**
 * **Une ligne de facture libre** : choisie dans les articles ou libre. Un
 * article pré-remplit la ligne — intitulé, unité, PU HT, taux — et la ligne
 * reste modifiable : c'est elle que la facture imprime (`plan-facture-libre.md`,
 * § 2.8). Les taux proposés sont ceux de l'activité, ceux qui ont un compte.
 *
 * Elle ne tient pas d'état : chaque frappe rend la ligne entière à son parent.
 */
@Component({
  selector: 'app-manual-invoice-line',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldButtonComponent, FoldComboboxComponent, FoldInputComponent, FoldListboxComponent],
  templateUrl: './manual-invoice-line.html',
  styleUrl: './manual-invoice-line.scss',
})
export class ManualInvoiceLine {
  readonly line = input.required<DraftLine>();
  /** « Ligne 3 », pour le lecteur d'écran et le bouton de retrait. */
  readonly name = input.required<string>();
  readonly articles = input<readonly ManualInvoiceArticleView[]>([]);
  readonly rates = input<readonly number[]>([]);

  readonly lineChange = output<DraftLine>();
  readonly removed = output();

  protected readonly units = UNIT_OPTIONS;
  protected readonly discountKinds = LINE_DISCOUNT_OPTIONS;

  protected readonly articleOptions = computed(() =>
    this.articles().map((article) => ({
      value: article.id,
      label: `${article.code} — ${article.label}`,
    })),
  );

  protected readonly rateOptions = computed(() =>
    this.rates().map((rate) => ({ value: rate, label: ratePercent(rate) })),
  );

  protected readonly discountLabel = computed(() =>
    this.line().discount.kind === 'percent' ? 'Remise (%)' : 'Rabais par unité (€ HT)',
  );

  protected set<K extends keyof DraftLine>(key: K, value: DraftLine[K]): void {
    this.lineChange.emit({ ...this.line(), [key]: value });
  }

  protected setUnit(unitCode: DraftUnit): void {
    this.set('unitCode', unitCode);
  }

  protected setDiscountKind(kind: DraftDiscountKind): void {
    this.set('discount', { kind, value: kind === 'none' ? '' : this.line().discount.value });
  }

  protected setDiscountValue(value: string): void {
    this.set('discount', { ...this.line().discount, value });
  }

  /** Un article choisi pré-remplit la ligne ; effacé, la ligne garde ce qu'elle porte. */
  protected pickArticle(articleId: string | null): void {
    if (articleId === null) {
      this.set('articleId', null);
      return;
    }
    const article = this.articles().find((candidate) => candidate.id === articleId);
    if (article === undefined) {
      return;
    }
    this.lineChange.emit({
      ...this.line(),
      articleId: article.id,
      label: article.label,
      unitCode: article.unitCode,
      unitPrice: millicentsField(article.defaultUnitPriceMillicents),
      vatRate: article.vatRatePercent,
    });
  }
}
