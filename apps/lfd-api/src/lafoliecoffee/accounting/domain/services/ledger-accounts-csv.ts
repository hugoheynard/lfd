import type { AssignedLedgerAccountView } from "@lfd/backoffice-contracts";

import { CSV_BOM, CSV_SEPARATOR, csvQuoted } from "../../../../platform/csv/csv-cells.js";

const HEADERS = ["Code comptable", "Raison sociale", "SIREN", "Référence client"] as const;

/** La correspondance des codes figés, que le cabinet importe : elle distingue deux homonymes. */
export function ledgerAccountsCsv(accounts: readonly AssignedLedgerAccountView[]): string {
  const rows = [
    HEADERS,
    ...accounts.map(({ code, legalName, siren, reference }) => [
      code,
      legalName,
      siren ?? "",
      reference ?? "",
    ]),
  ];
  return CSV_BOM + rows.map((row) => row.map(csvQuoted).join(CSV_SEPARATOR)).join("\r\n") + "\r\n";
}
