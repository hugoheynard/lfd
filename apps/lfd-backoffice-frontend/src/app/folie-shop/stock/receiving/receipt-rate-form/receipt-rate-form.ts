import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  output,
} from '@angular/core';
import type { SetFolieShopReceiptRatePayload } from '@lfd/backoffice-contracts';
import { FoldButtonComponent, FoldDateComponent, FoldInputComponent } from 'fold-ng';

import { parisToday } from '../../../../shared/paris-today';
import { perEuroErrors, perEuroOf } from '../../../purchasing/data/exchange-rate';
import { PageGestures } from '../../../purchasing/data/gestures';
import { ReceiptValuesService } from '../data/receipt-values.service';

/**
 * **Le taux d'une devise** pour cette réception (`plan-stock.md`, § 4.6) :
 * combien d'unités valent un euro, comme la banque l'affiche, son jour et sa
 * source. Il se corrige jusqu'à la validation.
 */
@Component({
  selector: 'app-receipt-rate-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldButtonComponent, FoldDateComponent, FoldInputComponent],
  templateUrl: './receipt-rate-form.html',
  styleUrl: './receipt-rate-form.scss',
})
export class ReceiptRateForm {
  private readonly api = inject(ReceiptValuesService);
  protected readonly gestures = new PageGestures();

  readonly receiptId = input.required<string>();
  readonly currencyCode = input.required<string>();
  readonly saved = input.required<SetFolieShopReceiptRatePayload | null>();
  readonly changed = output();

  /** La saisie — publique pour que la spec joue le geste sans le DOM de fold. */
  readonly perEuro = linkedSignal(() => this.saved()?.perEuro.replace('.', ',') ?? '');
  readonly ratedOn = linkedSignal(() => this.saved()?.ratedOn ?? '');
  readonly source = linkedSignal(() => this.saved()?.source ?? '');

  protected readonly today = parisToday();
  private readonly rate = computed(() => perEuroOf(this.perEuro()));
  protected readonly rateErrors = computed(() => perEuroErrors(this.perEuro()));
  readonly canSave = computed(() => {
    const saved = this.saved();
    const source = this.source().trim();
    const same =
      saved !== null &&
      saved.perEuro === this.rate() &&
      saved.ratedOn === this.ratedOn() &&
      saved.source === source;
    return (
      this.rate() !== null &&
      this.ratedOn() !== '' &&
      source !== '' &&
      !same &&
      !this.gestures.busy()
    );
  });

  async save(): Promise<void> {
    const perEuro = this.rate();
    if (perEuro === null || !this.canSave()) {
      return;
    }
    const done = await this.gestures.run(
      `Taux ${this.currencyCode()} enregistré.`,
      'Le taux n’a pas pu être enregistré.',
      () =>
        this.api.setRate(this.receiptId(), this.currencyCode(), {
          perEuro,
          ratedOn: this.ratedOn(),
          source: this.source().trim(),
        }),
    );
    if (done) {
      this.changed.emit();
    }
  }
}
