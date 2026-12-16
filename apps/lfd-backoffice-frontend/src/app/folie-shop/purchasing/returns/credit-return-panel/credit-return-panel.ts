import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  type OnInit,
  signal,
} from '@angular/core';
import type { FolieShopSupplierReturnView } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldDateComponent,
  FoldInputComponent,
  FoldPanelBodyComponent,
  type FoldPanelDefaults,
  FoldPanelFooterComponent,
  FoldPanelHeaderComponent,
  FoldPanelRef,
} from 'fold-ng';

import { CurrencyField } from '../../currency-field/currency-field';
import { CurrencyList } from '../../data/currency-list';
import { perEuroErrors, perEuroOf } from '../../data/exchange-rate';
import { PanelGesture } from '../../data/gestures';
import { minorUnitsErrors, minorUnitsOf } from '../../data/minor-units';
import { SuppliersService } from '../../data/suppliers.service';
import { SupplierReturnsService } from '../data/supplier-returns.service';

export interface CreditReturnPanelData {
  readonly supplierReturn: FolieShopSupplierReturnView;
}

const EURO = 'EUR';

/**
 * **Solder un retour par l'avoir du fournisseur** (`plan-stock.md`, § 4.8) :
 * ce que le document dit, et le taux s'il n'est pas en euros. Ferme sur `true`.
 * L'écran ne l'ouvre que sous `folie_shop_stock_value:write`.
 *
 * **2 appels** à l'ouverture : les devises, et le fournisseur pour la sienne.
 */
@Component({
  selector: 'app-credit-return-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CurrencyField,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldDateComponent,
    FoldInputComponent,
    FoldPanelBodyComponent,
    FoldPanelFooterComponent,
    FoldPanelHeaderComponent,
  ],
  templateUrl: './credit-return-panel.html',
  styleUrl: './credit-return-panel.scss',
})
export class CreditReturnPanel implements OnInit {
  static readonly foldPanel: FoldPanelDefaults = { side: 'auto', width: 'md' };

  private readonly api = inject(SupplierReturnsService);
  private readonly suppliers = inject(SuppliersService);
  private readonly ref = inject<FoldPanelRef<true>>(FoldPanelRef);
  protected readonly gesture = new PanelGesture();
  protected readonly currencies = new CurrencyList();

  readonly data = input.required<CreditReturnPanelData>();
  /** La saisie — publique pour que la spec joue le geste sans le DOM de fold. */
  readonly number = signal('');
  readonly issuedOn = signal('');
  readonly currencyCode = signal<string | null>(null);
  readonly amount = signal('');
  readonly perEuro = signal('');

  protected readonly foreign = computed(() => {
    const code = this.currencyCode();
    return code !== null && code !== EURO;
  });
  private readonly exponent = computed(() => this.currencies.exponentOf(this.currencyCode()));
  private readonly amountMinor = computed(() => {
    const exponent = this.exponent();
    return exponent === null ? null : minorUnitsOf(this.amount(), exponent);
  });
  protected readonly amountErrors = computed(() => {
    const exponent = this.exponent();
    return exponent === null ? [] : minorUnitsErrors(this.amount(), exponent);
  });
  protected readonly rateErrors = computed(() => perEuroErrors(this.perEuro()));
  readonly canSubmit = computed(
    () =>
      this.number().trim() !== '' &&
      this.issuedOn() !== '' &&
      (this.amountMinor() ?? 0) > 0 &&
      (!this.foreign() || perEuroOf(this.perEuro()) !== null) &&
      !this.gesture.busy(),
  );

  ngOnInit(): void {
    void this.proposeCurrency();
  }

  protected cancel(): void {
    this.ref.close();
  }

  async submit(): Promise<void> {
    const [currencyCode, amountMinor] = [this.currencyCode(), this.amountMinor()];
    if (currencyCode === null || amountMinor === null || !this.canSubmit()) {
      return;
    }
    const payload = {
      number: this.number().trim(),
      issuedOn: this.issuedOn(),
      currencyCode,
      amountMinor,
      perEuro: this.foreign() ? perEuroOf(this.perEuro()) : null,
    };
    await this.gesture.run('L’avoir n’a pas pu être enregistré.', async () => {
      await this.api.credit(this.data().supplierReturn.id, payload);
      this.ref.close(true);
    });
  }

  /** Une aide seulement : sans réponse, la devise se choisit. */
  private async proposeCurrency(): Promise<void> {
    const supplier = await this.suppliers
      .one(this.data().supplierReturn.supplierId)
      .catch(() => null);
    if (supplier !== null && this.currencyCode() === null) {
      this.currencyCode.set(supplier.currencyCode);
    }
  }
}
