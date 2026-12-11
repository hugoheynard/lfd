/** Fige le code comptable de ces clients : tous, ou aucun. */
export class AssignLedgerAccountsCommand {
  constructor(
    readonly accounts: readonly { readonly payerCompanyId: string; readonly code: string }[],
    readonly staffId: string,
    readonly intentKey: string,
  ) {}
}
