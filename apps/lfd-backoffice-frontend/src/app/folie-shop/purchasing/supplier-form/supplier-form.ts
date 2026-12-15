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

import { codeLabel, countryName, currencyName } from '../data/iso-names';

/**
 * **Ce qu'on dit d'un fournisseur** (`documentation/folie-shop/plan-stock.md`,
 * § 4.1), à sa déclaration comme à sa correction. Le pays et la devise se
 * saisissent par leur code, dont le nom se relit sous le champ : l'API ne sert
 * aucune des deux listes aux achats, et c'est elle qui refuse un code inconnu.
 */
@Component({
  selector: 'app-supplier-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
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
  readonly currency = linkedSignal(() => this.initial()?.currencyCode ?? '');
  readonly contact = linkedSignal(() => this.initial()?.contact ?? '');
  readonly manufacturingDays = linkedSignal(() => this.initial()?.manufacturingLeadDays ?? null);
  readonly transitDays = linkedSignal(() => this.initial()?.transitLeadDays ?? null);

  protected readonly countryHint = computed(() =>
    hintOf(codeOf(this.country()), countryName, 'Son code à deux lettres : CN, PT, TR, FR…'),
  );
  protected readonly currencyHint = computed(() =>
    hintOf(codeOf(this.currency()), currencyName, 'Son code à trois lettres : USD, CNY, EUR…'),
  );

  /** La saisie complète, ou `null` tant qu'il manque quelque chose. */
  private readonly details = computed<FolieShopSupplierDetails | null>(() => {
    const manufacturingLeadDays = this.manufacturingDays();
    const transitLeadDays = this.transitDays();
    const contact = this.contact().trim();
    const details = {
      name: this.name().trim(),
      countryCode: codeOf(this.country()),
      currencyCode: codeOf(this.currency()),
      contact: contact === '' ? null : contact,
    };
    return details.name === '' ||
      details.countryCode === '' ||
      details.currencyCode === '' ||
      manufacturingLeadDays === null ||
      transitLeadDays === null
      ? null
      : { ...details, manufacturingLeadDays, transitLeadDays };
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

function hintOf(code: string, nameOf: (code: string) => string | null, fallback: string): string {
  const name = nameOf(code);
  return name === null ? fallback : codeLabel(code, name);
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
