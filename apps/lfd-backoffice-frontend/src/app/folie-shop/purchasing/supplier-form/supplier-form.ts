import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  linkedSignal,
  output,
} from '@angular/core';
import type { FolieShopSupplierDetails } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldInputComponent,
  FoldNumberInputComponent,
  FoldTextareaComponent,
} from 'fold-ng';

import { CurrencyField } from '../currency-field/currency-field';
import { CurrencyList } from '../data/currency-list';
import { codeLabel, countryName } from '../data/iso-names';

/**
 * **Ce qu'on dit d'un fournisseur** (`documentation/folie-shop/plan-stock.md`,
 * § 4.1), à sa déclaration comme à sa correction. Le pays se
 * saisit par son code, dont le nom se relit sous le champ : l'API ne sert pas
 * cette liste, et c'est elle qui refuse un code inconnu. **1 appel** : les
 * devises.
 */
@Component({
  selector: 'app-supplier-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CurrencyField,
    FoldButtonComponent,
    FoldInputComponent,
    FoldNumberInputComponent,
    FoldTextareaComponent,
  ],
  templateUrl: './supplier-form.html',
  styleUrl: './supplier-form.scss',
})
export class SupplierForm {
  /** Le fournisseur à corriger ; `null` pour en déclarer un. */
  readonly initial = input<FolieShopSupplierDetails | null>(null);
  readonly busy = input(false);
  readonly submitLabel = input('Enregistrer');
  readonly submitted = output<FolieShopSupplierDetails>();

  /** La saisie — publique pour que la spec joue le geste sans le DOM de fold. */
  readonly name = linkedSignal(() => this.initial()?.name ?? '');
  readonly country = linkedSignal(() => this.initial()?.countryCode ?? '');
  readonly currency = linkedSignal<string | null>(() => this.initial()?.currencyCode ?? null);
  readonly contact = linkedSignal(() => this.initial()?.contact ?? '');
  readonly manufacturingDays = linkedSignal(() => this.initial()?.manufacturingLeadDays ?? null);
  readonly transitDays = linkedSignal(() => this.initial()?.transitLeadDays ?? null);

  protected readonly currencies = new CurrencyList();
  protected readonly countryHint = computed(() => {
    const code = codeOf(this.country());
    const name = countryName(code);
    return name === null ? 'Son code à deux lettres : CN, PT, TR, FR…' : codeLabel(code, name);
  });

  /** La saisie complète, ou `null` tant qu'il manque quelque chose. */
  private readonly details = computed<FolieShopSupplierDetails | null>(() => {
    const manufacturingLeadDays = this.manufacturingDays();
    const transitLeadDays = this.transitDays();
    const contact = this.contact().trim();
    const currencyCode = this.currency();
    const details = {
      name: this.name().trim(),
      countryCode: codeOf(this.country()),
      contact: contact === '' ? null : contact,
    };
    return details.name === '' ||
      details.countryCode === '' ||
      currencyCode === null ||
      manufacturingLeadDays === null ||
      transitLeadDays === null
      ? null
      : { ...details, currencyCode, manufacturingLeadDays, transitLeadDays };
  });
  readonly canSubmit = computed(() => {
    const details = this.details();
    return details !== null && !this.busy() && !sameDetails(details, this.initial());
  });

  submit(): void {
    const details = this.details();
    if (details !== null && this.canSubmit()) {
      this.submitted.emit(details);
    }
  }
}

function codeOf(raw: string): string {
  return raw.trim().toUpperCase();
}

function sameDetails(a: FolieShopSupplierDetails, b: FolieShopSupplierDetails | null): boolean {
  return (
    b !== null &&
    a.name === b.name &&
    a.countryCode === b.countryCode &&
    a.currencyCode === b.currencyCode &&
    a.contact === b.contact &&
    a.manufacturingLeadDays === b.manufacturingLeadDays &&
    a.transitLeadDays === b.transitLeadDays
  );
}
