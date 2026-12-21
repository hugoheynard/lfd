import { excludedOrderName } from "../excluded-order-name.js";

describe("excludedOrderName", () => {
  it("garde la raison sociale du site quand il en a une", () => {
    expect(
      excludedOrderName({ legalName: "Chalet Seul", payerLegalName: "SAS Alpes", tradeName: "X" }),
    ).toBe("Chalet Seul");
  });

  it("nomme le payeur d'un site sans raison sociale", () => {
    expect(
      excludedOrderName({ legalName: " ", payerLegalName: "SAS Alpes", tradeName: "Chalet 1" }),
    ).toBe("SAS Alpes");
  });

  it("se rabat sur l'enseigne, puis sur rien", () => {
    expect(
      excludedOrderName({ legalName: "", payerLegalName: undefined, tradeName: "Chalet 1" }),
    ).toBe("Chalet 1");
    expect(excludedOrderName({ legalName: undefined, payerLegalName: undefined })).toBe("");
  });
});
