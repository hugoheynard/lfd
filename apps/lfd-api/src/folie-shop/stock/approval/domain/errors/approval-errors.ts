import { DomainError } from "../../../../../platform/shared/errors/app-error.js";

export class InvalidApprovalThresholdError extends DomainError {
  constructor() {
    super(
      "folie_shop.stock.approval_threshold_invalid",
      "Le seuil d'approbation ne va pas : écrivez un montant en euros, zéro ou plus, au centime près.",
    );
  }
}
