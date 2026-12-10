import { Company } from "../company.js";
import {
  DeletedCompanyCannotBeAttachedError,
  DeletedPrincipalCannotReceiveSitesError,
  CompanyAlreadyDeletedError,
  CompanyHasOrdersError,
  CompanyNotDeletedError,
  InvalidDeletionReasonError,
  PrincipalWithSitesCannotBeDeletedError,
  SiteCannotBeDeletedError,
} from "../../errors/deletion-errors.js";
import { CompanyDeletion } from "../../value-objects/company-deletion.js";
import { HierarchyPlace } from "../../value-objects/hierarchy-place.js";

// L'instant n'est relu que tel quel, jamais comparé à l'horloge.
const AT = new Date("2026-11-22T09:00:00.000Z");

function company(over: {
  readonly id?: string;
  readonly hasSubAccounts?: boolean;
  readonly parentCompanyId?: string | null;
  readonly deletion?: CompanyDeletion | null;
}): Company {
  return Company.reconstitute({
    id: over.id ?? "c1",
    raisonSociale: "Ferme du Col SAS",
    enseigne: "Ferme du Col",
    formeJuridique: "SAS",
    siret: "81245678900021",
    vatNumber: "",
    contact: null,
    grantedTerms: [],
    requestedTerm: null,
    status: "pending",
    activatedAt: null,
    activatedBy: null,
    suspensionCause: null,
    nafCode: "",
    deletion: over.deletion ?? null,
    hierarchy: HierarchyPlace.reconstitute({
      parentCompanyId: over.parentCompanyId ?? null,
      hasSubAccounts: over.hasSubAccounts ?? false,
      groupWithoutDelivery: false,
    }),
  });
}

const GESTURE = {
  at: AT,
  byStaffId: "staff_1",
  byName: "Camille Durand",
  reason: "  Doublon de La Ferme du Col  ",
  hasOrders: false,
};

describe("Company.delete", () => {
  it("supprime un compte sans commande : instant, auteur, motif nettoyé, statut intact", () => {
    const subject = company({});

    subject.delete(GESTURE);

    const state = subject.toPersistence();
    expect(state.deletion).toMatchObject({
      deletedAt: AT,
      byStaffId: "staff_1",
      byName: "Camille Durand",
      reason: "Doublon de La Ferme du Col",
    });
    expect(state.status).toBe("pending");
    expect(state.statusChange).toBeNull();
  });

  it("garde l'auteur sans nom quand l'annuaire ne le connaît pas", () => {
    const subject = company({});

    subject.delete({ ...GESTURE, byName: "  " });

    expect(subject.deletionRecord?.byName).toBeNull();
  });

  it("refuse un compte qui a des commandes, et dit de le résilier", () => {
    const subject = company({});

    expect(() => subject.delete({ ...GESTURE, hasOrders: true })).toThrow(
      new CompanyHasOrdersError("c1").message,
    );
    expect(subject.deletionRecord).toBeNull();
  });

  it("refuse un site rattaché à un principal", () => {
    const subject = company({ parentCompanyId: "principal" });

    expect(() => subject.delete(GESTURE)).toThrow(SiteCannotBeDeletedError);
  });

  it("refuse un principal qui a des sites, en disant de les détacher", () => {
    const subject = company({ hasSubAccounts: true });

    expect(() => subject.delete(GESTURE)).toThrow(
      new PrincipalWithSitesCannotBeDeletedError("c1").message,
    );
    expect(subject.deletionRecord).toBeNull();
  });

  it("refuse un compte déjà supprimé : le premier motif reste", () => {
    const first = CompanyDeletion.reconstitute(AT, "staff_0", null, "Créé par erreur");
    const subject = company({ deletion: first });

    expect(() => subject.delete(GESTURE)).toThrow(CompanyAlreadyDeletedError);
    expect(subject.deletionRecord?.reason).toBe("Créé par erreur");
  });

  it.each(["", "   "])("refuse un motif vide (%j)", (reason) => {
    expect(() => company({}).delete({ ...GESTURE, reason })).toThrow(InvalidDeletionReasonError);
  });

  it("refuse un motif trop long", () => {
    expect(() => company({}).delete({ ...GESTURE, reason: "x".repeat(501) })).toThrow(
      InvalidDeletionReasonError,
    );
  });
});

describe("Company.attachTo — un compte supprimé hors de toute hiérarchie", () => {
  const deleted = CompanyDeletion.reconstitute(AT, "staff_0", null, "Doublon");

  it("refuse de rattacher un compte supprimé comme site", () => {
    const site = company({ deletion: deleted });

    expect(() => site.attachTo(company({ id: "principal" }))).toThrow(
      DeletedCompanyCannotBeAttachedError,
    );
    expect(site.parentCompanyId).toBeNull();
  });

  it("refuse de rattacher un site à une fiche principale supprimée", () => {
    const site = company({});

    expect(() => site.attachTo(company({ id: "principal", deletion: deleted }))).toThrow(
      DeletedPrincipalCannotReceiveSitesError,
    );
    expect(site.parentCompanyId).toBeNull();
  });

  it("rattache un compte restauré", () => {
    const site = company({});

    site.attachTo(company({ id: "principal" }));

    expect(site.parentCompanyId).toBe("principal");
  });
});

describe("Company.restore", () => {
  it("restaure un compte supprimé", () => {
    const subject = company({
      deletion: CompanyDeletion.reconstitute(AT, "staff_0", null, "Doublon"),
    });

    subject.restore();

    expect(subject.toPersistence().deletion).toBeNull();
  });

  it("refuse un compte qui n'est pas supprimé", () => {
    expect(() => company({}).restore()).toThrow(CompanyNotDeletedError);
  });
});
