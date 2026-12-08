import {
  HolderEmailChangedByMemberError,
  HolderEmailChangeRequiresTransferError,
} from "../../errors/holder-transfer-errors.js";
import { ContactDetails } from "../../value-objects/contact-details.js";
import { Company } from "../company.js";

/**
 * « Modifier » le détenteur corrige la personne, pas son adresse de connexion :
 * l'adresse se compare à celle du COMPTE détenteur, normalisée, jamais à la
 * fiche (qui peut avoir divergé).
 */

const ACCOUNT_EMAIL = "dumont.c@ccas.fr";
const SHEET = {
  firstName: "Christophe",
  lastName: "Dumont",
  fonction: "Cuisine",
  email: "cuisine@ccas.fr",
  phone: "06 11 22 33 44",
};

function company(): Company {
  return Company.reconstitute({
    id: "c1",
    raisonSociale: "CCAS",
    enseigne: "",
    formeJuridique: "SAS",
    siret: "81245678900021",
    vatNumber: "FR32812456789",
    contact: ContactDetails.create(SHEET),
    grantedTerms: [],
    requestedTerm: null,
    status: "active",
    activatedAt: null,
    activatedBy: null,
    suspensionCause: null,
    nafCode: "",
    kbis: null,
  });
}

function sent(email: string): ContactDetails {
  return ContactDetails.create({ ...SHEET, email });
}

describe("Company.changePrimaryContact — l'adresse du détenteur ne se déplace pas", () => {
  it("refuse (staff) une adresse autre que celle du compte, sans rien changer", () => {
    const target = company();
    expect(() => target.changePrimaryContact(sent("autre@ccas.fr"), ACCOUNT_EMAIL)).toThrow(
      HolderEmailChangeRequiresTransferError,
    );
    expect(target.contact?.email.value).toBe(SHEET.email);
  });

  it("refuse (membre) avec le refus qui renvoie à « Mes informations »", () => {
    expect(() =>
      company().changePrimaryContactAsMember(sent("autre@ccas.fr"), ACCOUNT_EMAIL),
    ).toThrow(HolderEmailChangedByMemberError);
  });

  it("une casse ou un blanc ne sont pas un changement, côté saisie comme côté compte", () => {
    expect(() =>
      company().changePrimaryContact(sent("  Dumont.C@CCAS.fr "), ACCOUNT_EMAIL),
    ).not.toThrow();
    expect(() =>
      company().changePrimaryContactAsMember(sent(ACCOUNT_EMAIL), " Dumont.C@ccas.FR"),
    ).not.toThrow();
  });

  it("fiche divergente : renvoyer l'adresse du compte est accepté et range la fiche sur le compte", () => {
    const target = company();
    expect(target.changePrimaryContact(sent(ACCOUNT_EMAIL), ACCOUNT_EMAIL)).toBe(true);
    expect(target.contact?.email.value).toBe(ACCOUNT_EMAIL);
  });

  it("garder l'adresse de la fiche quand elle diverge du compte est un refus", () => {
    expect(() => company().changePrimaryContact(sent(SHEET.email), ACCOUNT_EMAIL)).toThrow(
      HolderEmailChangeRequiresTransferError,
    );
  });

  it("sans compte détenteur, l'adresse reste éditable", () => {
    const target = company();
    expect(target.changePrimaryContact(sent("autre@ccas.fr"), null)).toBe(true);
    expect(target.contact?.email.value).toBe("autre@ccas.fr");
    expect(company().changePrimaryContactAsMember(sent("autre@ccas.fr"), null)).toBe(true);
  });
});
