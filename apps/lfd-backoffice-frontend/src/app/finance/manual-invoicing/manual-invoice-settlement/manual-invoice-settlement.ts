import { ChangeDetectionStrategy, Component, computed, input, model } from '@angular/core';
import type { ManualOnAccountTermsView } from '@lfd/backoffice-contracts';
import {
  FoldCardComponent,
  FoldChoiceCardComponent,
  FoldChoiceGroupComponent,
  FoldDateComponent,
  FoldElementTitleComponent,
  FoldTextareaComponent,
} from 'fold-ng';

import { accountDescription } from '../manual-invoice-account-terms';
import { PAYMENT_CHOICE_LABELS } from '../manual-invoice-format';

/**
 * **Règlement et livraison d'une saisie libre** (`plan-facture-libre.md`,
 * § 2.7, § 2.12 decies) : le moyen, l'échéance d'une facture par virement
 * ou la validité d'un devis — vides, celles de l'entité —, et la livraison.
 * « Au compte » n'est offert qu'à un client de l'annuaire, et sa carte dit ce
 * qui arrivera à ce client, ou pourquoi c'est refusé.
 */
@Component({
  selector: 'app-manual-invoice-settlement',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldCardComponent,
    FoldChoiceCardComponent,
    FoldChoiceGroupComponent,
    FoldDateComponent,
    FoldElementTitleComponent,
    FoldTextareaComponent,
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
  /** Ce que « au compte » fera pour lui, dit par le serveur ; `null` : pas encore lu. */
  readonly accountTerms = input<ManualOnAccountTermsView | null>(null);
  /** Le moyen retenu est « offert ». */
  readonly offered = input(false);
  /** Le délai de paiement de l'entité, en jours. */
  readonly dueDays = input<number | null>(null);
  /** La validité d'un devis de l'entité, en jours. */
  readonly validityDays = input<number | null>(null);

  protected readonly labels = PAYMENT_CHOICE_LABELS;

  protected readonly accountText = computed(() =>
    accountDescription(this.accountTerms(), this.quote()),
  );
  /** Un devis se juge en devenant facture : sa carte prévient sans se fermer. */
  protected readonly accountClosed = computed(
    () => !this.quote() && (this.accountTerms()?.refusal ?? null) !== null,
  );

  protected choosePayment(choice: string | null): void {
    if (choice !== null) {
      this.paymentChoice.set(choice);
    }
  }

  protected readonly dueHint = computed(() => {
    const days = this.dueDays();
    return days === null
      ? "Laissez vide pour le délai habituel de l'entité."
      : `Laissez vide pour ${String(days)} jours après l'émission.`;
  });

  protected readonly validityHint = computed(() => {
    const days = this.validityDays();
    return days === null
      ? "Laissez vide pour la validité habituelle de l'entité."
      : `Laissez vide pour ${String(days)} jours.`;
  });
}
