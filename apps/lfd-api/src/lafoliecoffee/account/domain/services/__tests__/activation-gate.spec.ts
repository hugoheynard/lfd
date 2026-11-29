import type { AdminCompanyDetailView } from "../../ports/admin-company.reader.js";
import { activationGate } from "../activation-gate.js";

/** Fiche de base : assujettie TVA, joignable, aucune pièce présente. */
function detail(over: Partial<AdminCompanyDetailView> = {}): AdminCompanyDetailView {
  return {
    id: "company_1",
    revision: 0,
    owner: null,
    warnings: [],
    reference: "C-1",
    raisonSociale: "Café",
    enseigne: "Le Pain Quotidien",
    formeJuridique: "SAS",
    siret: "12345678901234",
    siren: "",
    vatNumber: "",
    status: "pending",
    grantedTerms: [],
    requestedTerm: null,
    directDebitBlocked: false,
    primaryContact: {
      role: null,
      id: null,
      firstName: "L",
      lastName: "M",
      fonction: "",
      email: "l@m.fr",
      phone: "01 42 71 08 44",
    },
    kbis: null,
    hasOpenSupportRequest: false,
    parent: null,
    hierarchy: {
      parent: null,
      subAccounts: [],
      follows: [],
      groupWithoutDelivery: false,
      collectionForm: null,
    },
    // `pending` : le dossier est déposé, il n'a jamais été activé. `null` n'est
    // donc pas un remplissage — c'est ce que la fiche DIT, et la distinction avec
    // `createdAt` est celle qui date le chiffre d'affaires.
    activatedAt: null,
    createdAt: "2026-07-30T10:00:00.000Z",
    declaredVia: null,
    piecesReached: [],
    vatNumberRequired: true,
    archivedAt: null,
    archivedByName: null,
    archiveReason: null,
    hasBankAccount: false,
    addresses: { billing: null, deliveries: [] },
    activation: null,
    suspensionCause: null,
    contacts: [],
    chorusService: null,
    chorusServicePayerIsPublic: false,
    payerSettlesOnAccount: false,
    chorusRouting: null,
    fulfillmentPreference: {
      method: null,
      pickupAddressId: null,
      deliveryAddressId: null,
      signatureRequired: false,
    },
    ...over,
  };
}

/** Un dossier complet — on retire ensuite ce qu'on veut éprouver. */
const COMPLETE: Partial<AdminCompanyDetailView> = {
  vatNumber: "FR66812456789",
  kbis: {
    fileName: "k.pdf",
    uploadedAt: "2026-08-01T10:00:00.000Z",
    certified: true,
    certifiedAt: "2026-08-02T10:00:00.000Z",
    issuedOn: "2026-07-20",
    certifiedBy: { name: "Camille", role: "commercial" },
  },
  addresses: {
    billing: {
      id: "addr_b",
      label: "Siège",
      ligne1: "18 rue des Archives",
      ligne2: "",
      codePostal: "75004",
      ville: "Paris",
      pays: "France",
    },
    deliveries: [
      {
        specs: {
          note: "",
          slotList: { mode: "everyday", slots: [] },
          deliveryContact: null,
          gps: null,
          signatureRequired: false,
        },
        id: "addr_d",
        label: "Boutique",
        ligne1: "3 rue Oberkampf",
        ligne2: "",
        codePostal: "75011",
        ville: "Paris",
        pays: "France",
        isDefault: true,
        procedureStepCount: 0,
        depositAllowed: false,
      },
    ],
  },
};

describe("activationGate — le verdict, et il n'y en a qu'un", () => {
  it("dit ce qui bloque, pièce par pièce", () => {
    // Ni le KBIS ni la livraison : le premier est une convention interne, la
    // seconde un service qui n'existe pas.
    expect(activationGate(detail()).blocking).toEqual(["vat", "facturation"]);
  });

  it("ouvre la porte quand tout est réuni", () => {
    const gate = activationGate(detail(COMPLETE));
    expect(gate.blocking).toEqual([]);
    expect(gate.canActivate).toBe(true);
  });

  it("laisse passer un KBIS déposé mais pas vérifié — et le dit non fait", () => {
    // La vérification est une CONVENTION INTERNE : on veut voir l'extrait, on
    // ne veut pas perdre la commande de demain matin pour un PDF. Elle reste
    // dite « non faite » — c'est le signal qui la réclame, pas la porte.
    const deposited = {
      ...COMPLETE,
      kbis: {
        fileName: "k.pdf",
        uploadedAt: "2026-08-01T10:00:00.000Z",
        certified: false,
        certifiedAt: null,
        certifiedBy: null,
        issuedOn: null,
      },
    };
    const gate = activationGate(detail(deposited));
    expect(gate.blocking).toEqual([]);
    expect(gate.canActivate).toBe(true);
    expect(gate.checklist.find((check) => check.piece === "kbis")?.done).toBe(false);
  });

  it("réclame le KBIS sans le rendre bloquant", () => {
    // « Pas bloquante » n'est pas « pas demandée » : la pièce reste dans la
    // liste, avec son état, et c'est ce qui la fait remonter au staff.
    const kbis = activationGate(detail()).checklist.find((check) => check.piece === "kbis");
    expect(kbis).toBeDefined();
    expect(kbis?.blocking).toBe(false);
  });

  it("ne demande PLUS la livraison, tant que le service n'existe pas", () => {
    const pieces = activationGate(detail()).checklist.map((check) => check.piece);
    expect(pieces).toEqual(["vat", "kbis", "billing"]);
  });

  it("ne réclame pas de TVA à un non-assujetti", () => {
    const gate = activationGate(detail({ ...COMPLETE, vatNumberRequired: false }));
    expect(gate.blocking).toEqual([]);
  });

  it("refuse un compte qu'on ne peut appeler, dossier complet ou non", () => {
    // Un livreur devant une porte fermée sans numéro à composer, c'est une
    // commande qui repart au dépôt.
    const mute = detail({
      ...COMPLETE,
      primaryContact: {
        role: null,
        id: null,
        firstName: "L",
        lastName: "M",
        fonction: "",
        email: "l@m.fr",
        phone: "",
      },
    });
    expect(activationGate(mute).blocking).toEqual(["telephone"]);
  });

  it("accepte le numéro d'un interlocuteur, pas seulement du détenteur", () => {
    const viaContact = detail({
      ...COMPLETE,
      primaryContact: {
        role: null,
        id: null,
        firstName: "L",
        lastName: "M",
        fonction: "",
        email: "l@m.fr",
        phone: "",
      },
      contacts: [
        {
          emailVerified: false,
          contactId: "ct_1",
          role: "admin",
          firstName: "R",
          lastName: "P",
          fonction: "réception",
          email: "r@p.fr",
          phone: "06 12 34 56 78",
          access: "none",
        },
      ],
    });
    expect(activationGate(viaContact).blocking).toEqual([]);
  });

  it("exige l'identité légale", () => {
    // Sans SIRET, il n'y a rien à facturer.
    const sansSiret = detail({ ...COMPLETE, siret: "" });
    expect(activationGate(sansSiret).blocking).toEqual(["identite_legale"]);
  });

  it("exige un DÉTENTEUR, même sur un dossier complet par ailleurs", () => {
    // Un compte s'ouvre sur sa seule enseigne ; il ne devient pas client sans
    // personne à qui ouvrir l'espace. Activer ici fabriquerait un compte actif
    // dont la porte est murée.
    const sansDetenteur = detail({
      ...COMPLETE,
      primaryContact: {
        role: null,
        id: null,
        firstName: "",
        lastName: "",
        fonction: "",
        email: "",
        phone: "",
      },
      contacts: [
        {
          emailVerified: false,
          contactId: "ct_1",
          role: "admin",
          firstName: "R",
          lastName: "P",
          fonction: "réception",
          email: "r@p.fr",
          // Un numéro joignable : c'est bien le DÉTENTEUR qui manque, pas le
          // téléphone — les deux empêchements ne se recouvrent pas.
          phone: "06 12 34 56 78",
          access: "none",
        },
      ],
    });

    expect(activationGate(sansDetenteur).blocking).toEqual(["detenteur"]);
  });

  it("n'ouvre la porte QUE sur un compte en attente", () => {
    // Un compte actif, suspendu ou résilié ne s'active pas : allumer le bouton
    // promettrait ce que l'agrégat refuse.
    const actif = activationGate(detail({ ...COMPLETE, status: "active" }));
    expect(actif.blocking).toEqual([]);
    expect(actif.canActivate).toBe(false);
  });
  describe("un sous-compte qui suit la facturation (sous-comptes §2.1 bis)", () => {
    /** Un chalet : ni SIRET, ni forme, ni détenteur — tout le reste en règle. */
    const CHALET: Partial<AdminCompanyDetailView> = {
      ...COMPLETE,
      raisonSociale: "",
      formeJuridique: "",
      siret: "",
      primaryContact: { ...detail().primaryContact, email: "" },
    };
    const followingBilling = (status: "active" | "pending") => ({
      parent: { id: "groupe", enseigne: "Alpes Chalets", status },
      subAccounts: [],
      follows: [{ aspect: "billing" as const, since: "2026-08-01T10:00:00.000Z" }],
      groupWithoutDelivery: false,
      collectionForm: null,
    });

    it("n'exige ni identité légale ni détenteur quand le principal est actif", () => {
      const gate = activationGate(detail({ ...CHALET, hierarchy: followingBilling("active") }));

      expect(gate.blocking).toEqual([]);
      expect(gate.canActivate).toBe(true);
    });

    it("ne demande ni TVA ni adresse de facturation propres : ce sont celles du payeur", () => {
      const bare = { ...CHALET, vatNumber: "", addresses: { billing: null, deliveries: [] } };

      expect(
        activationGate(detail({ ...bare, hierarchy: followingBilling("active") })).blocking,
      ).toEqual([]);
      // Sans suivi actif, elles redeviennent les siennes.
      expect(
        activationGate(detail({ ...bare, hierarchy: followingBilling("pending") })).blocking,
      ).toEqual(["identite_legale", "detenteur", "vat", "facturation"]);
    });

    /**
     * Régression : la liste des pièces réclamait au site un extrait KBIS et une
     * adresse de facturation, et Mon compte l'affichait « à compléter ».
     */
    it("ne lui réclame ni TVA, ni KBIS, ni facturation dans la liste des pièces", () => {
      const bare = {
        ...CHALET,
        vatNumber: "",
        kbis: null,
        addresses: { billing: null, deliveries: [] },
      };

      expect(
        activationGate(detail({ ...bare, hierarchy: followingBilling("active") })).checklist,
      ).toEqual([]);
      expect(
        activationGate(detail({ ...bare, hierarchy: followingBilling("pending") })).checklist.map(
          (check) => check.piece,
        ),
      ).toEqual(["vat", "kbis", "billing"]);
    });

    it("le principal, lui, ne s'active pas sans TVA ni facturation : c'est là qu'elles sont exigées", () => {
      const principal = detail({
        ...COMPLETE,
        vatNumber: "",
        addresses: { billing: null, deliveries: [] },
      });

      expect(activationGate(principal).blocking).toEqual(["vat", "facturation"]);
    });

    it("les exige si le principal n'est pas actif", () => {
      const gate = activationGate(detail({ ...CHALET, hierarchy: followingBilling("pending") }));

      expect(gate.blocking).toEqual(["identite_legale", "detenteur"]);
    });

    it("les exige quand il suit le principal pour autre chose que la facturation", () => {
      const pricingOnly = {
        ...followingBilling("active"),
        follows: [{ aspect: "pricing" as const, since: "2026-08-01T10:00:00.000Z" }],
      };

      expect(activationGate(detail({ ...CHALET, hierarchy: pricingOnly })).blocking).toEqual([
        "identite_legale",
        "detenteur",
      ]);
    });
  });
});

describe("activationGate — un organisme public", () => {
  const CHORUS = {
    commitmentRequired: true,
    serviceCodeRequired: false,
    defaultServiceCode: "",
    commitmentTiming: "at_order" as const,
    checkedOn: "2026-11-01",
    checkedBy: { name: "Camille", role: "commercial" },
  };
  const PUBLIC: Partial<AdminCompanyDetailView> = {
    ...COMPLETE,
    formeJuridique: "public_state",
    vatNumber: "",
    vatNumberRequired: false,
    kbis: null,
  };

  it("ne demande pas d'extrait KBIS, et demande la fiche Chorus Pro sans bloquer", () => {
    const gate = activationGate(detail(PUBLIC));

    expect(gate.checklist).toEqual([
      { piece: "vat", blocking: true, done: true },
      { piece: "chorus", blocking: false, done: false },
      { piece: "billing", blocking: true, done: true },
    ]);
    expect(gate.blocking).toEqual([]);
    expect(gate.canActivate).toBe(true);
  });

  it("coche la fiche Chorus Pro quand elle est relevée", () => {
    const gate = activationGate(detail({ ...PUBLIC, chorusRouting: CHORUS }));

    expect(gate.checklist).toContainEqual({ piece: "chorus", blocking: false, done: true });
    expect(gate.canActivate).toBe(true);
  });

  it("ne change rien hors forme publique, même avec une fiche Chorus rangée", () => {
    const gate = activationGate(detail({ ...COMPLETE, chorusRouting: CHORUS }));

    expect(gate.checklist.map((check) => check.piece)).toEqual(["vat", "kbis", "billing"]);
    expect(gate.blocking).toEqual([]);
  });
});
