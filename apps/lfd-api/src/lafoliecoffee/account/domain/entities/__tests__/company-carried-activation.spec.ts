import { CompanyDeletion } from "../../value-objects/company-deletion.js";
import type { CompanyStatus } from "../../value-objects/company-status.js";
import { HierarchyPlace } from "../../value-objects/hierarchy-place.js";
import { Company } from "../company.js";
import { chaletCompany, principalCompany } from "./company-hierarchy-fixtures.js";

// Instants relus tels quels, jamais comparés à l'horloge.
const AT = new Date(0);
const AGENT = { staffUserId: "staff_1", name: "Lou Martin", role: "Commerciale" };

/** Un site d'organisme public, sans papiers propres, sous le principal `groupe`. */
function publicSite(status: CompanyStatus = "pending"): Company {
  return Company.reconstitute({
    id: "ecole",
    raisonSociale: "",
    enseigne: "Cantine du Mont-Blanc",
    formeJuridique: "public_establishment",
    siret: "",
    vatNumber: "",
    contact: null,
    grantedTerms: [],
    requestedTerm: null,
    status,
    activatedAt: null,
    activatedBy: null,
    suspensionCause: null,
    nafCode: "",
    hierarchy: HierarchyPlace.reconstitute({
      parentCompanyId: "groupe",
      hasSubAccounts: false,
      groupWithoutDelivery: false,
    }),
  });
}

/** Le chalet, sous `groupe`, dans un statut et un état de suppression choisis. */
function chaletIn(status: CompanyStatus, deletion: CompanyDeletion | null = null): Company {
  return Company.reconstitute({
    id: "chalet",
    raisonSociale: "",
    enseigne: "Chalet Edelweiss",
    formeJuridique: "",
    siret: "",
    vatNumber: "",
    contact: null,
    grantedTerms: [],
    requestedTerm: null,
    status,
    activatedAt: status === "pending" ? null : AT,
    activatedBy: null,
    suspensionCause: null,
    nafCode: "",
    deletion,
    hierarchy: HierarchyPlace.reconstitute({
      parentCompanyId: "groupe",
      hasSubAccounts: false,
      groupWithoutDelivery: false,
    }),
  });
}

describe("Company.activateAsCarried — un site porté par son principal actif", () => {
  it("porté, principal actif, joignable : le site passe actif, forme `carried`, auteur l'agent", () => {
    const site = chaletCompany();

    expect(site.activateAsCarried(AT, true, principalCompany(), AGENT)).toBe(true);

    expect(site.status).toBe("active");
    expect(site.activationMode).toBe("carried");
    expect(site.toPersistence()).toMatchObject({ activatedAt: AT, activatedBy: AGENT });
  });

  it.each<[string, () => Company, Company | null, boolean]>([
    ["sans porteur (ne suit pas `billing`)", chaletCompany, null, true],
    ["principal en attente", chaletCompany, principalCompany("pending"), true],
    ["principal suspendu", chaletCompany, principalCompany("suspended"), true],
    ["porteur qui n'est pas son principal", () => chaletCompany("autre"), principalCompany(), true],
    ["injoignable", chaletCompany, principalCompany(), false],
    ["déjà actif", () => chaletIn("active"), principalCompany(), true],
    ["suspendu", () => chaletIn("suspended"), principalCompany(), true],
    ["ouvert au comptoir", () => chaletIn("counter_opened"), principalCompany(), true],
    ["résilié", () => chaletIn("terminated"), principalCompany(), true],
  ])("%s : renvoie faux, ne lève pas, rien ne change", (_case, site, carrier, reachable) => {
    const company = site();
    const before = company.toPersistence();

    expect(company.activateAsCarried(AT, reachable, carrier, AGENT)).toBe(false);

    expect(company.toPersistence()).toEqual(before);
    expect(company.activationMode).toBeNull();
  });

  it("un site supprimé ne se rouvre pas", () => {
    const site = chaletIn(
      "pending",
      CompanyDeletion.record({ at: AT, byStaffId: "staff_1", byName: "Lou", reason: "Doublon" }),
    );

    expect(site.activateAsCarried(AT, true, principalCompany(), AGENT)).toBe(false);
    expect(site.status).toBe("pending");
  });

  it("un site porté de forme publique n'ouvre pas son propre crédit", () => {
    const site = publicSite();

    expect(site.activateAsCarried(AT, true, principalCompany(), AGENT)).toBe(true);

    expect(site.grantedTerms).toEqual([]);
    expect(site.settlesOnAccount()).toBe(false);
  });
});

describe("Company.activate — l'activation manuelle", () => {
  it("écrit la forme `manual`", () => {
    const site = chaletCompany();

    site.activate(AT, true, AGENT, principalCompany());

    expect(site.activationMode).toBe("manual");
  });

  /**
   * Régression : un site public porté par son principal recevait son propre
   * crédit à l'activation manuelle, que la boutique lui proposait ensuite.
   */
  it("un site public porté n'ouvre pas son propre crédit", () => {
    const site = publicSite();

    site.activate(AT, true, AGENT, principalCompany());

    expect(site.grantedTerms).toEqual([]);
  });
});
