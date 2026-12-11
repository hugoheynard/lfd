import type { LedgerAccountsView } from "@lfd/backoffice-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { InvoicedPayers } from "../../../../invoicing/channels/readings/index.js";
import { LedgerCodeRegister } from "../../domain/entities/ledger-code-register.js";
import { LedgerAccountsReader } from "../../domain/ports/ledger-code-register.repository.js";
import { PayerNamesReader } from "../../domain/ports/payer-names.reader.js";
import { PayerReferencesReader } from "../../domain/ports/payer-references.reader.js";
import { LAFOLIECOFFEE_ISSUING_APPLICATION } from "../../domain/services/issuing-application.js";
import { ListLedgerAccountsQuery } from "./list-ledger-accounts.query.js";

/** Les propositions sont calculées à la lecture, et n'écrivent rien. */
@QueryHandler(ListLedgerAccountsQuery)
export class ListLedgerAccountsHandler implements IQueryHandler<
  ListLedgerAccountsQuery,
  LedgerAccountsView
> {
  constructor(
    private readonly payers: InvoicedPayers,
    private readonly accounts: LedgerAccountsReader,
    private readonly names: PayerNamesReader,
    private readonly references: PayerReferencesReader,
  ) {}

  async execute(): Promise<LedgerAccountsView> {
    const [invoiced, assigned] = await Promise.all([
      this.payers.of(LAFOLIECOFFEE_ISSUING_APPLICATION),
      this.accounts.all(),
    ]);
    const proposals = LedgerCodeRegister.of(assigned).proposalsFor(invoiced);
    const assignedIds = assigned.map((account) => account.payerCompanyId);
    const [names, references] = await Promise.all([
      this.names.ofCompanies(assignedIds),
      this.references.ofCompanies([
        ...assignedIds,
        ...proposals.map(({ payer }) => payer.payerCompanyId),
      ]),
    ]);
    return {
      pending: proposals.map(({ payer, code }) => ({
        ...payer,
        reference: references.get(payer.payerCompanyId) ?? null,
        proposedCode: code,
      })),
      assigned: assigned.map((account) => ({
        ...account,
        legalName: names.get(account.payerCompanyId)?.legalName || account.legalName,
        reference: references.get(account.payerCompanyId) ?? null,
      })),
    };
  }
}
