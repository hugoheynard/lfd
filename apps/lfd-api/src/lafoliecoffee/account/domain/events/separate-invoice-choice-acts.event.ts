import type { JournalFactType } from "@lfd/backoffice-contracts/journal-facts";

import { ACCOUNT_FACTS } from "./account-facts.js";
import type { NamedRef } from "./journal-names.js";
import { CompanyStaffAct } from "./staff-acts.event.js";

/**
 * L'équipe a ouvert ou fermé « Ce client peut demander une facture à part ».
 * L'auteur est sur la ligne du journal, pas dans la charge.
 */
export class SeparateInvoiceChoiceSetEvent extends CompanyStaffAct {
  constructor(
    company: NamedRef,
    readonly enabled: boolean,
  ) {
    super(company);
  }
  protected type(): JournalFactType {
    return ACCOUNT_FACTS.separateInvoiceChoiceSet;
  }
  protected override details(): Record<string, unknown> {
    return { enabled: this.enabled };
  }
}
