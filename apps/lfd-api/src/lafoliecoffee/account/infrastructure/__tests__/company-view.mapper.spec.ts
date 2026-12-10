import { accountSettlementOf, toCompanyView, type CompanyViewRow } from "../company-view.mapper.js";

/** L'instant du dépôt n'est comparé à aucune horloge : il est seulement recopié. */
const UPLOADED = new Date(0);

const ROW: CompanyViewRow = {
  id: "c_site",
  reference: "C-000001",
  raisonSociale: "Les Halles SAS",
  enseigne: "Les Halles",
  formeJuridique: "SAS",
  siret: "73282932000074",
  siren: "732829320",
  vatNumber: "FR44732829320",
  status: "active",
  grantedTerms: ["monthly"],
  requestedTerm: null,
  directDebitBlockedAt: null,
  inHouse: [],
  preferredFulfillmentMethod: null,
  preferredPickupAddressId: null,
  preferredDeliveryAddressId: null,
  deliverySignatureRequired: false,
  kbisFileName: null,
  kbisUploadedAt: null,
  kbisCertifiedAt: null,
  contactPrenom: "Camille",
  contactNom: "Rousseau",
  contactFonction: "Gérante",
  contactEmail: "camille@halles.fr",
  contactTelephone: "01 42 71 08 44",
  memberships: [],
  follows: [],
  contacts: [
    {
      id: "k1",
      prenom: "Lou",
      nom: "Martin",
      fonction: "Cheffe",
      email: "lou@halles.fr",
      telephone: "06",
      role: "orders",
    },
  ],
};

describe("toCompanyView", () => {
  it("dit la nature du PAYEUR : le principal suivi en facturation, sinon la société", () => {
    expect(toCompanyView("owner", ROW).payerIsPublic).toBe(false);
    expect(
      toCompanyView("owner", { ...ROW, formeJuridique: "public_establishment" }).payerIsPublic,
    ).toBe(true);
    const site = {
      ...ROW,
      formeJuridique: "",
      follows: [
        {
          parentId: "c_principal",
          parent: {
            status: "active" as const,
            formeJuridique: "public_state",
            grantedTerms: [],
            directDebitBlockedAt: null,
            inHouse: [],
            enseigne: "Chalets du Lac",
            raisonSociale: "Chalets SAS",
          },
        },
      ],
    };
    expect(toCompanyView("owner", site).payerIsPublic).toBe(true);
  });

  /**
   * Régression : un site facturé chez son principal servait SON crédit (vide),
   * et la boutique cachait « au compte » alors que la passation l'acceptait.
   */
  it("sert le crédit et la suspension du PAYEUR pour un site facturé chez son principal", () => {
    const site = {
      ...ROW,
      grantedTerms: [],
      follows: [
        {
          parentId: "c_principal",
          parent: {
            status: "active" as const,
            formeJuridique: "SAS",
            grantedTerms: ROW.grantedTerms,
            directDebitBlockedAt: null,
            inHouse: [],
            enseigne: "Chalets du Lac",
            raisonSociale: "Chalets SAS",
          },
        },
      ],
    };
    expect(toCompanyView("admin", site)).toMatchObject({
      grantedTerms: ["monthly"],
      directDebitBlocked: false,
      billedByParent: true,
    });
    expect(toCompanyView("admin", ROW).billedByParent).toBe(false);
    const suspended = {
      ...site,
      follows: [
        {
          parentId: "c_principal",
          parent: {
            status: "active" as const,
            formeJuridique: "SAS",
            grantedTerms: ROW.grantedTerms,
            directDebitBlockedAt: UPLOADED,
            inHouse: [],
            enseigne: "Chalets du Lac",
            raisonSociale: "Chalets SAS",
          },
        },
      ],
    };
    expect(toCompanyView("admin", suspended).directDebitBlocked).toBe(true);
  });

  it("dit si le PAYEUR est un de nos restaurants : sa période « maison » en cours", () => {
    expect(toCompanyView("owner", ROW).payerIsInHouse).toBe(false);
    expect(toCompanyView("owner", { ...ROW, inHouse: [{ id: "ih1" }] }).payerIsInHouse).toBe(true);
    const site = {
      ...ROW,
      follows: [
        {
          parentId: "c_principal",
          parent: {
            status: "active" as const,
            formeJuridique: "SAS",
            grantedTerms: [],
            directDebitBlockedAt: null,
            inHouse: [{ id: "ih_principal" }],
            enseigne: "",
            raisonSociale: "Chalets SAS",
          },
        },
      ],
    };
    expect(toCompanyView("owner", site).payerIsInHouse).toBe(true);
  });

  it("nomme le payeur d'un site : son enseigne, sinon sa raison sociale ; personne pour un compte seul", () => {
    expect(toCompanyView("owner", ROW).payerName).toBeNull();
    const site = {
      ...ROW,
      follows: [
        {
          parentId: "c_principal",
          parent: {
            status: "active" as const,
            formeJuridique: "SAS",
            grantedTerms: [],
            directDebitBlockedAt: null,
            inHouse: [],
            enseigne: "Chalets du Lac",
            raisonSociale: "Chalets SAS",
          },
        },
      ],
    };
    expect(toCompanyView("owner", site).payerName).toBe("Chalets du Lac");
    const unnamed = {
      ...site,
      follows: [{ parentId: "c_principal", parent: { ...site.follows[0]!.parent, enseigne: " " } }],
    };
    expect(toCompanyView("owner", unnamed).payerName).toBe("Chalets SAS");
  });

  it("porte le rôle que l'appelant a établi — le rôle effectif d'un site atteint", () => {
    expect(toCompanyView("admin", ROW).role).toBe("admin");
    expect(toCompanyView("owner", ROW).role).toBe("owner");
  });

  it("aplatit le contact principal, rôle constaté donc null, et renomme les additionnels", () => {
    const view = toCompanyView("owner", ROW);
    expect(view.primaryContact).toEqual({
      id: null,
      role: null,
      firstName: "Camille",
      lastName: "Rousseau",
      fonction: "Gérante",
      email: "camille@halles.fr",
      phone: "01 42 71 08 44",
    });
    expect(view.contacts).toEqual([
      {
        id: "k1",
        firstName: "Lou",
        lastName: "Martin",
        fonction: "Cheffe",
        email: "lou@halles.fr",
        phone: "06",
        role: "orders",
      },
    ]);
  });

  it("lit l'adresse du détenteur sur son COMPTE quand la fiche en garde une autre", () => {
    const view = toCompanyView("owner", {
      ...ROW,
      memberships: [{ user: { email: "dumont@halles.fr" } }],
    });

    expect(view.primaryContact).toMatchObject({ firstName: "Camille", email: "dumont@halles.fr" });
  });

  it("dérive prélèvement suspendu, TVA exigée et préférence d'acheminement", () => {
    const view = toCompanyView("owner", { ...ROW, directDebitBlockedAt: UPLOADED });
    expect(view.directDebitBlocked).toBe(true);
    expect(view.vatNumberRequired).toBe(true);
    expect(view.fulfillmentPreference).toEqual({
      method: null,
      pickupAddressId: null,
      deliveryAddressId: null,
      signatureRequired: false,
    });
  });

  it("KBIS : absent sans fichier, certifié seulement si validé", () => {
    expect(toCompanyView("owner", ROW).kbis).toBeNull();
    const deposited = { ...ROW, kbisFileName: "kbis.pdf", kbisUploadedAt: UPLOADED };
    expect(toCompanyView("owner", deposited).kbis).toEqual({
      fileName: "kbis.pdf",
      uploadedAt: UPLOADED.toISOString(),
      certified: false,
    });
    expect(
      toCompanyView("owner", { ...deposited, kbisCertifiedAt: UPLOADED }).kbis?.certified,
    ).toBe(true);
  });
});

describe("accountSettlementOf — la règle de la passation, servie à la boutique", () => {
  function site(
    status: CompanyViewRow["status"],
    parent: { readonly status: CompanyViewRow["status"]; readonly blocked?: boolean },
  ): CompanyViewRow {
    return {
      ...ROW,
      status,
      grantedTerms: [],
      follows: [
        {
          parentId: "c_principal",
          parent: {
            status: parent.status,
            formeJuridique: "SAS",
            grantedTerms: ["monthly"],
            directDebitBlockedAt: parent.blocked === true ? UPLOADED : null,
            inHouse: [],
            enseigne: "Purple Ski",
            raisonSociale: "Purple Ski SAS",
          },
        },
      ],
    };
  }

  it("une société active avec crédit : accordé", async () => {
    await expect(accountSettlementOf(ROW)).resolves.toBe("granted");
  });

  /** Régression : un site en attente voyait « Ajouter au compte » sur le crédit de son principal. */
  it("un site en attente sous un principal qui a du crédit : rien", async () => {
    await expect(accountSettlementOf(site("pending", { status: "active" }))).resolves.toBe("none");
  });

  it("un site actif dont le payeur est suspendu : rien", async () => {
    await expect(accountSettlementOf(site("active", { status: "suspended" }))).resolves.toBe(
      "none",
    );
  });

  it("un site actif sous un principal au prélèvement bloqué : bloqué", async () => {
    await expect(
      accountSettlementOf(site("active", { status: "active", blocked: true })),
    ).resolves.toBe("blocked");
  });

  it("un site actif porté par un principal actif à crédit : accordé", async () => {
    await expect(accountSettlementOf(site("active", { status: "active" }))).resolves.toBe(
      "granted",
    );
  });
});
