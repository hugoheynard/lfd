import { ledgerAccountsCsv } from "../ledger-accounts-csv.js";

it("écrit la correspondance, la référence absente laissée vide", () => {
  const csv = ledgerAccountsCsv([
    {
      payerCompanyId: "a",
      code: "CLECHALET",
      legalName: "Le Chalet; SAS",
      siren: "552100554",
      reference: "C-9P2X4B",
    },
    { payerCompanyId: "b", code: "CX", legalName: "X", siren: "", reference: null },
  ]);

  expect(csv.slice(1).split("\r\n")).toEqual([
    `"Code comptable";"Raison sociale";"SIREN";"Référence client"`,
    `"CLECHALET";"Le Chalet; SAS";"552100554";"C-9P2X4B"`,
    `"CX";"X";"";""`,
    "",
  ]);
});
