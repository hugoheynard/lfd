import { euros } from '../invoice-dossier-format';

/** « + 198,00 € de factures libres », sous la somme des bons ; `null` : aucune. */
export function manualInvoicesLabel(cents: number | undefined): string | null {
  return cents === undefined || cents === 0 ? null : `+ ${euros(cents)} de factures libres`;
}
