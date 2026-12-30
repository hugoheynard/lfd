import { frenchBankAccountOf } from "../french-bank-account.js";

describe("frenchBankAccountOf — le RIB contenu dans un IBAN français", () => {
  it("découpe banque, guichet, compte et clé, espaces compris", () => {
    expect(frenchBankAccountOf("FR14 2004 1010 0505 0001 3M02 606")).toEqual({
      bankCode: "20041",
      branchCode: "01005",
      accountNumber: "0500013M026",
      key: "06",
    });
  });

  it("ne découpe pas un compte étranger, ni un IBAN tronqué", () => {
    expect(frenchBankAccountOf("DE89370400440532013000")).toBeNull();
    expect(frenchBankAccountOf("FR142004101005")).toBeNull();
    expect(frenchBankAccountOf("")).toBeNull();
  });
});
