import { payerNameOf } from "../order-payer-name.js";

/**
 * Le nom de qui paie une commande, que « À valider » des rattrapages montre :
 * la règle de l'argent (`COALESCE(billed_company_id, company_id)`), la raison
 * sociale, et le particulier sans société.
 */

const PERSON = { firstName: "Camille", lastName: "Martin" };

describe("payerNameOf", () => {
  it("le payeur copié à la passation l'emporte sur la société qui commande", () => {
    expect(
      payerNameOf({
        billedCompany: { raisonSociale: "Groupe du Port SAS" },
        company: { raisonSociale: "Boulangerie du Port — site Nord" },
        placedBy: PERSON,
      }),
    ).toBe("Groupe du Port SAS");
  });

  it("sans payeur copié, la société qui commande paie", () => {
    expect(
      payerNameOf({
        billedCompany: null,
        company: { raisonSociale: "  Boulangerie du Port SARL " },
        placedBy: PERSON,
      }),
    ).toBe("Boulangerie du Port SARL");
  });

  it("sans société, le particulier se nomme « Prénom Nom »", () => {
    expect(payerNameOf({ billedCompany: null, company: null, placedBy: PERSON })).toBe(
      "Camille Martin",
    );
    expect(
      payerNameOf({
        billedCompany: null,
        company: null,
        placedBy: { firstName: " Camille ", lastName: "" },
      }),
    ).toBe("Camille");
  });

  it("une société payeuse sans raison sociale n'est pas nommée par la personne qui a commandé", () => {
    expect(
      payerNameOf({
        billedCompany: { raisonSociale: "  " },
        company: { raisonSociale: "Boulangerie du Port SARL" },
        placedBy: PERSON,
      }),
    ).toBeNull();
    expect(
      payerNameOf({ billedCompany: null, company: { raisonSociale: "" }, placedBy: PERSON }),
    ).toBeNull();
  });

  it("un particulier sans nom reste sans nom, jamais inventé", () => {
    expect(
      payerNameOf({
        billedCompany: null,
        company: null,
        placedBy: { firstName: "", lastName: " " },
      }),
    ).toBeNull();
  });
});
