import { CompanyHasNoHolderError } from "../../errors/account-errors.js";
import { CounterAccountHasNoMembersError } from "../../errors/counter-account-errors.js";
import type { CompanyStatus } from "../../value-objects/company-status.js";
import { ContactDetails } from "../../value-objects/contact-details.js";
import { Company } from "../company.js";

const FORMER = {
  firstName: "Christophe",
  lastName: "Dumont",
  fonction: "Chef",
  email: "dumont.c@ccas.fr",
  phone: "06 11 22 33 44",
};

const NEXT = { ...FORMER, firstName: "Cuisine", lastName: "", email: "cuisine@ccas.fr" };

function company(input: { contact?: ContactDetails | null; status?: CompanyStatus } = {}): Company {
  return Company.reconstitute({
    id: "c1",
    raisonSociale: "CCAS",
    enseigne: "",
    formeJuridique: "",
    siret: "",
    vatNumber: "",
    contact: input.contact === undefined ? ContactDetails.create(FORMER) : input.contact,
    grantedTerms: [],
    requestedTerm: null,
    status: input.status ?? "active",
    activatedAt: null,
    activatedBy: null,
    suspensionCause: null,
    nafCode: "",
  });
}

describe("Company.transferHolder", () => {
  it("pose le contact du nouveau détenteur, adresse comprise", () => {
    const target = company();

    target.transferHolder(ContactDetails.create(NEXT));

    expect(target.contact?.email.value).toBe("cuisine@ccas.fr");
    expect(target.contact?.firstName.value).toBe("Cuisine");
  });

  it("transfère même quand la fiche porte déjà l'adresse de la cible (fiche divergente)", () => {
    // Le cas du CCAS : la fiche dit la nouvelle adresse, la clé est ailleurs.
    const target = company({ contact: ContactDetails.create(NEXT) });

    expect(() => target.transferHolder(ContactDetails.create(NEXT))).not.toThrow();
    expect(target.contact?.email.value).toBe("cuisine@ccas.fr");
  });

  it("refuse une société sans détenteur : on le rattache, on ne le transfère pas", () => {
    const target = company({ contact: null });

    expect(() => target.transferHolder(ContactDetails.create(NEXT))).toThrow(
      CompanyHasNoHolderError,
    );
    expect(target.contact).toBeNull();
  });

  it("refuse un compte comptoir, qui n'a pas de membres", () => {
    const target = company({ status: "counter_opened" });

    expect(() => target.transferHolder(ContactDetails.create(NEXT))).toThrow(
      CounterAccountHasNoMembersError,
    );
    expect(target.contact?.email.value).toBe("dumont.c@ccas.fr");
  });
});
