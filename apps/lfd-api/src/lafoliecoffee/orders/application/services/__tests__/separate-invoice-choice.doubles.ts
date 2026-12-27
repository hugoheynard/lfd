import { SeparateInvoiceChoicePolicy } from "../../../domain/ports/separate-invoice-choice-policy.js";
import type { PayerCommitmentTerms } from "../../../domain/services/budget-commitment-rule.js";

/** Les payeurs à qui le choix est ouvert ; chaque question retenue. */
export class OpenChoices extends SeparateInvoiceChoicePolicy {
  readonly asked: string[] = [];
  private readonly open: ReadonlySet<string>;

  constructor(...open: readonly string[]) {
    super();
    this.open = new Set(open);
  }

  isOpenFor(payerCompanyId: string): Promise<boolean> {
    this.asked.push(payerCompanyId);
    return Promise.resolve(this.open.has(payerCompanyId));
  }
}

/** Un organisme public, au moment d'engagement donné. */
export function publicTerms(timing: "at_order" | "on_period_quote"): PayerCommitmentTerms {
  return {
    kind: "public",
    commitmentRequired: false,
    serviceCodeRequired: false,
    defaultServiceCode: "",
    timing,
  };
}
