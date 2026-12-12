import { ChangeDetectionStrategy, Component, computed, input, model } from '@angular/core';
import {
  FoldCalloutComponent,
  FoldCardComponent,
  FoldDateComponent,
  FoldElementTitleComponent,
  FoldTextareaComponent,
  FoldViewToggleComponent,
  type FoldViewToggleOption,
} from 'fold-ng';

import { PAYMENT_CHOICE_LABELS } from '../manual-invoice-format';

/**
 * **Règlement et livraison d'une saisie libre** (`plan-facture-libre.md`,
 * § 2.7, § 2.12 decies) : le moyen, l'échéance d'une facture par virement
 * ou la validité d'un devis — vides, celles de l'entité —, et la livraison.
 * « Au compte » n'est offert qu'à un client de l'annuaire.
 */
@Component({
  selector: 'app-manual-invoice-settlement',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldCalloutComponent,
    FoldCardComponent,
    FoldDateComponent,
    FoldElementTitleComponent,
    FoldTextareaComponent,
    FoldViewToggleComponent,
  ],
  templateUrl: './manual-invoice-settlement.html',
  styleUrl: './manual-invoice-settlement.scss',
})
export class ManualInvoiceSettlement {
  readonly paymentChoice = model('transfer');
  readonly dueOn = model('');
  readonly deliveredOn = model('');
  readonly deliveredUntil = model('');
  readonly deliveryAddress = model('');
  /** La validité d'un devis ; vide : celle de l'entité. */
  readonly validUntil = model('');

  /** La saisie d'un devis : la validité remplace l'échéance. */
  readonly quote = input(false);
  /** L'acheteur est un client de l'annuaire : « au compte » est offert. */
  readonly onAccount = input(false);
  /** Le moyen retenu est « offert ». */
  readonly offered = input(false);
  /** Le délai de paiement de l'entité, en jours. */
  readonly dueDays = input<number | null>(null);
  /** La validité d'un devis de l'entité, en jours. */
  readonly validityDays = input<number | null>(null);

  protected readonly paymentOptions = computed<readonly FoldViewToggleOption[]>(() => [
    { value: 'transfer', label: PAYMENT_CHOICE_LABELS.transfer },
    ...(this.onAccount() ? [{ value: 'on_account', label: PAYMENT_CHOICE_LABELS.on_account }] : []),
    { value: 'offered', label: PAYMENT_CHOICE_LABELS.offered },
  ]);

  protected readonly dueHint = computed(() => {
    const days = this.dueDays();
    return days === null
      ? "Vide : le délai de l'entité."
      : `Vide : ${String(days)} jours après l'émission, le délai de l'entité.`;
  });

  protected readonly validityHint = computed(() => {
    const days = this.validityDays();
    return days === null
      ? "Vide : la validité de l'entité."
      : `Vide : ${String(days)} jours, la validité de l'entité.`;
  });
}
