import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import type { BillableArticleView, ManualInvoiceArticleView } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldComboboxComponent,
  FoldInputComponent,
  FoldListboxComponent,
} from 'fold-ng';

import { ratePercent } from '../../../comptabilite/invoice-dossier-format';
import { millicentsField } from '../../../commercial/tarification/grille/price-field';
import type { BillableBuyer } from '../billable-articles.service';
import { CatalogueArticlePicker } from '../catalogue-article-picker/catalogue-article-picker';
import type { DraftDiscountKind, DraftLine, DraftUnit } from '../manual-invoice-draft';
import { LINE_DISCOUNT_OPTIONS, UNIT_OPTIONS } from '../manual-invoice-format';

/**
 * **Une ligne de facture libre** : prise au catalogue La Folie Coffee, dans
 * les articles de la comptabilité, ou libre. Un article du catalogue est au
 * prix de l'acheteur, que la page demande ; taper un prix l'arrête là. Un
 * article pré-remplit la ligne — intitulé, unité, PU HT, taux — et la ligne
 * reste modifiable : c'est elle que la facture imprime (`plan-facture-libre.md`,
 * § 2.8).
 *
 * Elle ne tient pas d'état : chaque frappe rend la ligne entière à son parent.
 */
@Component({
  selector: 'app-manual-invoice-line',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CatalogueArticlePicker,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldComboboxComponent,
    FoldInputComponent,
    FoldListboxComponent,
  ],
  templateUrl: './manual-invoice-line.html',
  styleUrl: './manual-invoice-line.scss',
})
export class ManualInvoiceLine {
  readonly line = input.required<DraftLine>();
  /** « Ligne 3 », pour le lecteur d'écran et le bouton de retrait. */
  readonly name = input.required<string>();
  readonly articles = input<readonly ManualInvoiceArticleView[]>([]);
  readonly rates = input<readonly number[]>([]);
  /** L'acheteur dont on propose le catalogue ; `null` : pas encore choisi, ou droit manquant. */
  readonly buyer = input<BillableBuyer | null>(null);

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

  protected readonly priceHint = computed(() => {
    switch (this.line().catalogue?.priceOrigin) {
      case 'buyer':
        return "Le prix de l'acheteur, à cette quantité.";
      case 'manual':
        return 'Prix tapé : il ne se recalcule plus.';
      default:
        return 'Cinq décimales au plus.';
    }
  });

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

  /** Un prix tapé ne se recalcule plus. */
  protected setUnitPrice(unitPrice: string): void {
    const line = this.line();
    this.lineChange.emit({
      ...line,
      unitPrice,
      catalogue: line.catalogue === null ? null : { ...line.catalogue, priceOrigin: 'manual' },
    });
  }

  /** Redonne la main au prix de l'acheteur : la page le redemande. */
  protected followBuyerPrice(): void {
    const line = this.line();
    if (line.catalogue !== null) {
      this.lineChange.emit({
        ...line,
        catalogue: { ...line.catalogue, priceOrigin: 'buyer' },
        priceNote: null,
      });
    }
  }

  /** L'article pris au catalogue ; son prix arrive avec celui de l'acheteur. */
  protected pickCatalogue(article: BillableArticleView): void {
    this.lineChange.emit({
      ...this.line(),
      articleId: null,
      catalogue: { reference: article.reference, priceOrigin: 'buyer' },
      priceNote: null,
      label: article.label,
      unitCode: article.unitCode,
      unitPrice: '',
      vatRate: article.vatRatePercent,
    });
  }

  /** La ligne redevient libre et garde ce qu'elle porte. */
  protected clearCatalogue(): void {
    this.lineChange.emit({ ...this.line(), catalogue: null, priceNote: null });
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
      catalogue: null,
      priceNote: null,
      label: article.label,
      unitCode: article.unitCode,
      unitPrice: millicentsField(article.defaultUnitPriceMillicents),
      vatRate: article.vatRatePercent,
    });
  }
}
