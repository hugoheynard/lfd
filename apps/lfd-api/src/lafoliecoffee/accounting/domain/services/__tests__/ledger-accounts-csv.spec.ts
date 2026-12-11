import { ledgerAccountsCsv } from "../ledger-accounts-csv.js";

it("écrit la correspondance, la référence absente laissée vide", () => {
  const csv = ledgerAccountsCsv([
    {
      payerCompanyId: "a",
      code: "C-LECHALET",
      legalName: "Le Chalet; SAS",
      siren: "552100554",
      reference: "C-9P2X4B",
    },
    { payerCompanyId: "b", code: "C-X", legalName: "X", siren: "", reference: null },
  ]);

  expect(csv.slice(1).split("\r\n")).toEqual([
    `"Code comptable";"Raison sociale";"SIREN";"Référence client"`,
    `"C-LECHALET";"Le Chalet; SAS";"552100554";"C-9P2X4B"`,
    `"C-X";"X";"";""`,
    "",
  ]);
});
