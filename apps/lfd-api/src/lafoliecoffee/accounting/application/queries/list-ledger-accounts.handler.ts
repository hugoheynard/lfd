import type { LedgerAccountsView } from "@lfd/backoffice-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { InvoicedPayers } from "../../../../invoicing/channels/readings/index.js";
import { LedgerCodeRegister } from "../../domain/entities/ledger-code-register.js";
import { LedgerAccountsReader } from "../../domain/ports/ledger-code-register.repository.js";
import { PayerNamesReader } from "../../domain/ports/payer-names.reader.js";
import { PayerReferencesReader } from "../../domain/ports/payer-references.reader.js";
import { LAFOLIECOFFEE_ISSUING_APPLICATION } from "../../domain/services/issuing-application.js";
import { ListLedgerAccountsQuery } from "./list-ledger-accounts.query.js";

/**
 * Les propositions sont calculées à la lecture, et n'écrivent rien. Les
 * acheteurs ponctuels n'y paraissent pas : leur compte est choisi à la
 * création, avec la facture libre (`plan-facture-libre.md`, § 2.10).
 */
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
    const proposals = LedgerCodeRegister.of(assigned).proposalsFor(
      invoiced.map((payer) => ({ ...payer, payerKind: "company" as const })),
    );
    const sirens = new Map(invoiced.map((payer) => [payer.payerCompanyId, payer.siren]));
    const companies = assigned.filter((account) => account.payerKind === "company");
    const assignedIds = companies.map((account) => account.payerCompanyId);
    const [names, references] = await Promise.all([
      this.names.ofCompanies(assignedIds),
      this.references.ofCompanies([
        ...assignedIds,
        ...proposals.map(({ payer }) => payer.payerCompanyId),
      ]),
    ]);
    return {
      pending: proposals.map(({ payer, code }) => ({
        payerCompanyId: payer.payerCompanyId,
        legalName: payer.legalName,
        siren: sirens.get(payer.payerCompanyId) ?? "",
        reference: references.get(payer.payerCompanyId) ?? null,
        proposedCode: code,
      })),
      assigned: companies.map((account) => ({
        payerCompanyId: account.payerCompanyId,
        siren: account.siren,
        code: account.code,
        legalName: names.get(account.payerCompanyId)?.legalName || account.legalName,
        reference: references.get(account.payerCompanyId) ?? null,
      })),
    };
  }
}
