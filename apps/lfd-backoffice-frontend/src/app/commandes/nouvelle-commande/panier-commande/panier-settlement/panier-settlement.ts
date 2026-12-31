import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { STAFF_SETTLEMENT_LABELS, type StaffSettlement } from '@lfd/contracts';
import { FoldCalloutComponent, FoldCheckboxComponent } from 'fold-ng';

import { BudgetCommitmentFields } from '../../../budget-commitment-fields/budget-commitment-fields';
import { SEPARATE_INVOICE_LABEL } from '../../../separate-invoice';
import { OfferReasonFields } from '../../offer-reason-fields/offer-reason-fields';
import type { PanierInputs } from '../state/panier-inputs';
import type { PanierSettlementRules } from '../state/panier-settlement-rules';

/**
 * Comment la commande d'un pro se règle. Rien à choisir pour un de nos restaurants
 * (commande interne) ni pour un organisme public (au compte, facture Chorus).
 */
@Component({
  selector: 'app-panier-settlement',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BudgetCommitmentFields, FoldCalloutComponent, FoldCheckboxComponent, OfferReasonFields],
  templateUrl: './panier-settlement.html',
  styleUrl: './panier-settlement.scss',
})
export class PanierSettlement {
  readonly inputs = input.required<PanierInputs>();
  readonly rules = input.required<PanierSettlementRules>();
  /** Prise sur la vitrine : un lien n'en tient la part que le temps de régler. */
  readonly shelfEntry = input.required<boolean>();
  readonly settlementChange = output<StaffSettlement>();

  protected readonly labels = STAFF_SETTLEMENT_LABELS;
  protected readonly separateInvoiceLabel = SEPARATE_INVOICE_LABEL;
}
