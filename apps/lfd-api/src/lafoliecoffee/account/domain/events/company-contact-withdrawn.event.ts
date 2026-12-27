import type { JournalFactType } from "@lfd/backoffice-contracts/journal-facts";

import type { StoredNotedContact } from "../ports/noted-contact.reader.js";
import { ACCOUNT_FACTS } from "./account-facts.js";
import type { NamedRef } from "./journal-names.js";
import { CompanyStaffAct } from "./staff-acts.event.js";

/**
 * Un contact noté par erreur est annulé. Le journal ne s'efface pas : ce fait
 * désigne celui qu'il annule, et les lecteurs écartent les deux
 * (`withoutWithdrawnContacts`).
 */
export class CompanyContactWithdrawnEvent extends CompanyStaffAct {
  constructor(
    company: NamedRef,
    readonly contact: StoredNotedContact,
  ) {
    super(company);
  }
  protected type(): JournalFactType {
    return ACCOUNT_FACTS.companyContactWithdrawn;
  }
  protected override details(): Record<string, unknown> {
    const { id, mode, date } = this.contact;
    return { notedContactId: id, mode, date };
  }
}
