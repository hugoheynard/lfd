import { computed, type Signal } from '@angular/core';
import type { StaffSettlement } from '@lfd/contracts';

import {
  budgetCommitmentGaps,
  commitmentOnQuote,
  commitmentStandingOf,
  proposedCommitmentNumber,
} from '../../../budget-commitment';
import { externalOrderNumberLengthIssue } from '../../../external-order-number';
import { separateInvoiceOffered } from '../../../separate-invoice';
import type { PanierInputs } from './panier-inputs';

/** **Le règlement d'un pro** : ses modes, son engagement budgétaire, sa facture. */
export class PanierSettlementRules {
  /**
   * @param canOffer offrir est un droit à part (`b2b_offer_order:write`) : sans lui,
   * « Offerte » n'est pas montré — le serveur le refuserait de toute façon.
   */
  constructor(
    private readonly inputs: Pick<
      PanierInputs,
      | 'draft'
      | 'linkOffered'
      | 'payerIsInHouse'
      | 'commitmentRequirements'
      | 'externalOrderNumberAccepted'
    >,
    readonly canOffer: Signal<boolean>,
  ) {}

  readonly settlement = computed(() => this.inputs.draft().settlement());

  /** Le compte d'abord : c'est le régime négocié. */
  readonly modes = computed<readonly StaffSettlement[]>(() => [
    'account',
    ...(this.inputs.linkOffered() ? (['link'] as const) : []),
    ...(this.canOffer() ? (['offered'] as const) : []),
  ]);

  /** La case « Facturer cette commande à part » a lieu d'être. */
  readonly separateInvoiceOffered = computed(() =>
    separateInvoiceOffered({
      settlement: this.settlement(),
      payerIsInHouse: this.inputs.payerIsInHouse(),
      onPeriodQuote: commitmentOnQuote(this.inputs.commitmentRequirements()),
    }),
  );

  /** L'engagement en cours de la société, jugé contre la journée choisie. */
  readonly commitmentStanding = computed(() =>
    commitmentStandingOf(
      this.inputs.commitmentRequirements()?.currentCommitment ?? null,
      this.inputs.draft().requestedDate(),
    ),
  );

  /** Le numéro saisi, sinon celui de l'engagement en cours. */
  readonly commitmentNumber = computed(() =>
    this.inputs.draft().commitmentNumberFor(proposedCommitmentNumber(this.commitmentStanding())),
  );

  readonly commitmentGaps = computed(() =>
    budgetCommitmentGaps(
      this.inputs.commitmentRequirements(),
      this.commitmentNumber(),
      this.inputs.draft().commitmentServiceCode(),
    ),
  );

  /** La référence du client est trop longue : dit sous le champ, et la validation attend. */
  readonly referenceIssue = computed(() =>
    this.inputs.externalOrderNumberAccepted()
      ? externalOrderNumberLengthIssue(this.inputs.draft().externalOrderNumber())
      : null,
  );
}
