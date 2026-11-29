/**
 * **Un payeur dans sa clôture** — ses factures, leurs bons, leur pointage et
 * leurs écarts de v1 (`plan-pointage-avant-facture.md`, § 27 et § 28).
 */
export class GetPointageClosurePayerQuery {
  constructor(
    readonly legalEntityId: string,
    /** ISO — la clôture. */
    readonly closesAt: string,
    readonly payerCompanyId: string,
  ) {}
}
