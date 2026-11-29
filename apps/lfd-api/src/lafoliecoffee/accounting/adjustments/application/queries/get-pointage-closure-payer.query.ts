/**
 * **Un payeur dans sa clôture** — ses factures, leurs bons, leur pointage et
 * leurs écarts de v1 (`le-pointage-et-les-rattrapages.md`).
 */
export class GetPointageClosurePayerQuery {
  constructor(
    readonly legalEntityId: string,
    /** ISO — la clôture. */
    readonly closesAt: string,
    readonly payerCompanyId: string,
  ) {}
}
