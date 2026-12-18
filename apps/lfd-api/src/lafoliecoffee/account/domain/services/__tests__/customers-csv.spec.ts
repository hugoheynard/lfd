import type { AdminCompanyView } from "@lfd/contracts";

import type { CustomerBillingReadiness } from "../../../../accounting/domain/ports/customer-billing-readiness.reader.js";
import type { CompanyDeliveryTiming } from "../../ports/delivery-timings.reader.js";
import { customersCsv as writeCsv, type CustomersCsvSource } from "../customers-csv.js";

/**
 * Ce fichier part chez le comptable et ne revient jamais nous dire qu'il est
 * cassé. Les cas visent les pannes qui ne se voient pas à l'ouverture : un SIRET
 * devenu notation scientifique, une raison sociale qui décale sa ligne, et une
 * colonne d'activation remplie pour un compte qui ne l'a jamais été.
 */
function company(over: Partial<AdminCompanyView> = {}): AdminCompanyView {
  return {
    id: "c1",
    reference: "C-000123",
    raisonSociale: "Boulangerie du Lac",
    enseigne: "Le Fournil",
    formeJuridique: "SARL",
    siret: "81245678900021",
    siren: "",
    vatNumber: "FR66812456789",
    status: "active",
    grantedTerms: [],
    requestedTerm: null,
    directDebitBlocked: false,
    primaryContact: {
      id: null,
      firstName: "Camille",
      lastName: "Roux",
      fonction: "Gérante",
      email: "camille@fournil.fr",
      phone: "0479000000",
      role: null,
    },
    owner: null,
    kbis: null,
    hasOpenSupportRequest: false,
    parent: null,
    createdAt: "2026-06-02T08:30:00.000Z",
    declaredVia: null,
    piecesReached: [],
    archivedAt: null,
    activatedAt: "2026-09-01T14:00:00.000Z",
    warnings: [],
    ...over,
  };
}

function customersCsv(
  companies: readonly AdminCompanyView[],
  over: Partial<CustomersCsvSource> = {},
): string {
  return writeCsv({
    companies,
    activity: [],
    billing: [],
    timings: [],
    generalWindowMode: "deadline",
    today: "2026-12-17",
    ...over,
  });
}

/** La cellule d'une colonne de la première ligne ; aucune valeur d'essai n'y porte de « ; ». */
function cell(csv: string, header: string): string | undefined {
  const at = (csv.split("\r\n")[0] ?? "").split(";").indexOf(header);
  return firstBodyLine(csv).split(";")[at]?.replace(/^"|"$/gu, "");
}

function bodyLines(csv: string): string[] {
  return csv
    .replace(/^\uFEFF/u, "")
    .trimEnd()
    .split("\r\n")
    .slice(1);
}

/**
 * **La première ligne de corps, ou un échec qui se lit.**
 *
 * `bodyLines(csv)[0]` rend `string | undefined` : un CSV sans corps donnerait
 * `undefined.endsWith(…)`, c'est-à-dire une pile qui accuse le test au lieu du
 * générateur. Refuser ici nomme la vraie panne — le CSV n'a produit aucune
 * ligne — et c'est toujours celle-là qu'on cherche.
 */
function firstBodyLine(csv: string): string {
  const [line] = bodyLines(csv);
  if (line === undefined) {
    throw new Error("le CSV ne porte aucune ligne de corps");
  }
  return line;
}

describe("customersCsv", () => {
  it("écrit « sans e-mail » pour une fiche sans adresse, plutôt qu'une case vide", () => {
    const csv = customersCsv([
      company({ primaryContact: { ...company().primaryContact, email: "" } }),
    ]);
    expect(cell(csv, "E-mail")).toBe("sans e-mail");
  });

  it("🔴 met le SIRET entre guillemets — sans quoi le tableur en fait 8,12457E+13", () => {
    // La panne la plus courante d'un CSV, et la plus silencieuse : le fichier
    // s'ouvre, la colonne est là, et le numéro est faux.
    const line = firstBodyLine(customersCsv([company()]));

    expect(line).toContain('"81245678900021"');
  });

  it("met aussi le SIREN entre guillemets, juste après le SIRET", () => {
    // Même panne que le SIRET : un identifiant lu comme un nombre perd sa forme.
    const csv = customersCsv([company({ siret: "81245678800023", siren: "812456788" })]);

    expect(csv.split("\r\n")[0]).toContain("SIRET;SIREN;");
    expect(firstBodyLine(csv)).toContain('"81245678800023";"812456788";');
  });

  it("ouvre par un BOM et sépare au point-virgule", () => {
    const csv = customersCsv([company({ raisonSociale: "Crêperie Créole" })]);

    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain("Crêperie Créole");
    expect(csv.split("\r\n")[0]).toContain("Référence;Raison sociale");
  });

  it("laisse la date d'activation VIDE pour un compte jamais activé", () => {
    // Y recopier la création ferait compter des clients qui n'en sont pas.
    const csv = customersCsv([company({ status: "pending", activatedAt: null })]);

    expect(cell(csv, "Activé le")).toBe("");
    expect(cell(csv, "Statut")).toBe("En attente");
  });

  it("réduit les instants à des JOURS, sans conversion de fuseau", () => {
    // Le fichier sert à retrouver un dossier, pas à dater une écriture à
    // l'heure près : convertir ferait basculer d'un jour les comptes ouverts
    // après 22 h, et personne ne verrait pourquoi.
    const line = firstBodyLine(customersCsv([company()]));

    expect(line).toContain("2026-06-02");
    expect(line).toContain("2026-09-01");
    expect(line).not.toContain("T08:30");
  });

  it("dit les statuts et les délais en français", () => {
    const line = firstBodyLine(
      customersCsv([company({ status: "suspended", grantedTerms: ["monthly"] })]),
    );

    expect(line).toContain("Suspendu");
    expect(line).toContain("Paiement au compte");
  });

  it("échappe un point-virgule dans une raison sociale", () => {
    const line = firstBodyLine(customersCsv([company({ raisonSociale: "Dupont ; Fils" })]));

    expect(line).toContain('"Dupont ; Fils"');
  });

  it("🔴 ne porte NI rue NI code postal — chaque colonne est une donnée répandue", () => {
    // Ce fichier part par courriel et se copie. Le test tient la décision, pas
    // le commentaire qui l'explique : ajouter une colonne se décide.
    const csv = customersCsv([company()]);

    expect(csv.split("\r\n")[0]).not.toMatch(/rue|code postal|ville/iu);
    expect(csv).toContain("camille@fournil.fr");
  });

  it("donne le téléphone du compte détenteur, celui de la fiche à défaut, sans perdre le zéro", () => {
    const owner = { firstName: "Léa", lastName: "Roux", email: "lea@fournil.fr" };

    expect(
      cell(
        customersCsv([company({ owner: { ...owner, phone: "0611223344" } })]),
        "Téléphone du détenteur",
      ),
    ).toBe("0611223344");
    expect(
      cell(customersCsv([company({ owner: { ...owner, phone: " " } })]), "Téléphone du détenteur"),
    ).toBe("0479000000");
    expect(firstBodyLine(customersCsv([company()]))).toContain('"0479000000"');
  });

  it("rend l'en-tête seul sur un portefeuille vide", () => {
    const csv = customersCsv([]);

    expect(bodyLines(csv)).toEqual([]);
    expect(csv).toContain("Référence;Raison sociale");
  });

  describe("les commandes", () => {
    const activity = {
      companyId: "c1",
      orders: 3,
      pickups: 1,
      deliveries: 2,
      placedByStaff: 1,
      revenueTtcCents: 10_550,
      revenueHtCents: 10_000,
    };

    it("dit le nombre, l'acheminement, la part de l'équipe et le CA", () => {
      const csv = customersCsv([company()], { activity: [activity] });

      expect(cell(csv, "Nombre de commandes")).toBe("3");
      expect(cell(csv, "Retraits")).toBe("1");
      expect(cell(csv, "Livraisons")).toBe("2");
      expect(cell(csv, "% prises par l'équipe")).toBe("33");
      expect(cell(csv, "CA total HT")).toBe("100,00");
      expect(cell(csv, "CA total TTC")).toBe("105,50");
    });

    it("laisse la part de l'équipe vide quand le client n'a jamais commandé", () => {
      const csv = customersCsv([company()]);

      expect(cell(csv, "Nombre de commandes")).toBe("0");
      expect(cell(csv, "% prises par l'équipe")).toBe("");
    });
  });

  describe("la livraison", () => {
    const noSlots = { mode: "everyday" as const, slots: [] };
    const address = (
      timing: CompanyDeliveryTiming["timing"],
      label = "Boutique",
    ): CompanyDeliveryTiming => ({ companyId: "c1", label, timing });

    it.each([
      [
        "un créneau",
        {
          windowMode: "slot" as const,
          slotList: { mode: "everyday" as const, slots: [{ start: "06:00", end: "08:00" }] },
        },
        "Créneau",
        "06:00-08:00",
      ],
      [
        "une échéance",
        {
          windowMode: "deadline" as const,
          deadlines: { mode: "everyday" as const, times: ["06:00", "11:00"] },
          slotList: noSlots,
        },
        "Échéance",
        "avant 06:00 et avant 11:00",
      ],
      [
        "une heure fixe",
        {
          windowMode: "exact" as const,
          deadlines: { mode: "everyday" as const, times: ["07:30"] },
          slotList: noSlots,
        },
        "Heure fixe",
        "à 07:30",
      ],
    ])("dit %s", (_name, timing, mode, hours) => {
      const csv = customersCsv([company()], { timings: [address(timing)] });

      expect(cell(csv, "Mode de livraison")).toBe(mode);
      expect(cell(csv, "Horaires de livraison")).toBe(hours);
    });

    it("dit qu'une adresse sans réglage suit le réglage général", () => {
      const csv = customersCsv([company()], { timings: [address(null)] });

      expect(cell(csv, "Mode de livraison")).toBe("Échéance (réglage général)");
      expect(cell(csv, "Horaires de livraison")).toBe("");
    });

    it("réunit les jours aux mêmes heures et tait les jours sans heure", () => {
      const early = [{ start: "06:00", end: "07:00" }];
      const csv = customersCsv([company()], {
        timings: [
          address({
            windowMode: "slot",
            slotList: {
              mode: "perDay",
              byDay: {
                mon: early,
                tue: early,
                wed: null,
                thu: null,
                fri: null,
                sat: [{ start: "09:00", end: "10:00" }],
                sun: [],
              },
            },
          }),
        ],
      });

      expect(cell(csv, "Horaires de livraison")).toBe("lun mar 06:00-07:00, sam 09:00-10:00");
    });

    it("nomme les adresses quand il y en a plusieurs, et dit un réglage illisible", () => {
      const csv = customersCsv([company()], {
        timings: [address(null, "Gare"), address("unreadable", "Port")],
      });

      expect(cell(csv, "Adresses de livraison")).toBe("2");
      expect(cell(csv, "Mode de livraison")).toBe(
        "Gare : Échéance (réglage général) | Port : Réglage illisible",
      );
    });
  });

  describe("le Kbis", () => {
    const kbis = (issuedOn: string | null, certified = true): AdminCompanyView["kbis"] => ({
      fileName: "kbis.pdf",
      uploadedAt: "2026-10-01T08:00:00.000Z",
      certified,
      certifiedAt: certified ? "2026-10-02T08:00:00.000Z" : null,
      certifiedBy: null,
      issuedOn,
    });

    it.each([
      ["2026-11-01", "Moins de 3 mois"],
      ["2026-08-01", "Plus de 3 mois"],
      ["2025-11-01", "Plus d'un an, à redemander"],
      [null, "Date inconnue"],
    ])("vérifié, délivré le %s : %s", (issuedOn, age) => {
      const csv = customersCsv([company({ kbis: kbis(issuedOn) })]);

      expect(cell(csv, "Kbis")).toBe("Vérifié");
      expect(cell(csv, "Âge du Kbis")).toBe(age);
    });

    it("distingue absent, à vérifier, et porté par le principal", () => {
      expect(cell(customersCsv([company()]), "Kbis")).toBe("Absent");
      expect(cell(customersCsv([company({ kbis: kbis(null, false) })]), "Kbis")).toBe(
        "Déposé, à vérifier",
      );
      expect(cell(customersCsv([company({ legalIdentityCarriedByParent: true })]), "Kbis")).toBe(
        "Porté par le compte principal",
      );
    });
  });

  it("dit un sous-compte et nomme son principal, par sa raison sociale sans enseigne", () => {
    const site = company({ id: "c2", parent: { id: "c1", enseigne: "" } });
    const csv = customersCsv([site, company({ enseigne: "" })]);

    expect(cell(csv, "Sous-compte")).toBe("Oui");
    expect(cell(csv, "Compte principal")).toBe("Boulangerie du Lac");
    expect(cell(customersCsv([company()]), "Sous-compte")).toBe("Non");
  });

  describe("la facturation", () => {
    const readiness = (over: Partial<CustomerBillingReadiness> = {}): CustomerBillingReadiness => ({
      companyId: "c1",
      payerCompanyId: "c1",
      inHouse: false,
      blockers: [],
      paysByTransfer: false,
      papers: { hasBankAccount: false, mandate: null },
      ...over,
    });

    it("dit facturable, et le mandat signé, daté et scanné", () => {
      const csv = customersCsv([company({ grantedTerms: ["monthly"] })], {
        billing: [
          readiness({
            papers: {
              hasBankAccount: true,
              mandate: { state: "signed", signedOn: "2026-10-03", scanned: true },
            },
          }),
        ],
      });

      expect(cell(csv, "Facturable")).toBe("Oui");
      expect(cell(csv, "Règlement")).toBe("Au compte, par prélèvement");
      expect(cell(csv, "RIB")).toBe("Oui");
      expect(cell(csv, "Mandat")).toBe("Signé");
      expect(cell(csv, "Mandat signé le")).toBe("2026-10-03");
      expect(cell(csv, "Mandat signé scanné")).toBe("Oui");
    });

    it("nomme ce qui manque, et distingue un mandat édité d'un mandat absent", () => {
      const csv = customersCsv([company()], {
        billing: [
          readiness({
            blockers: [
              { code: "buyer_siren_missing", message: "…" },
              { code: "buyer_address_missing", message: "…" },
            ],
            papers: {
              hasBankAccount: false,
              mandate: { state: "drafted", signedOn: null, scanned: false },
            },
          }),
        ],
      });

      expect(cell(csv, "Facturable")).toBe("Non");
      expect(cell(csv, "Ce qui manque pour facturer")).toBe("SIREN, adresse de facturation");
      expect(cell(csv, "Règlement")).toBe("Carte à la commande");
      expect(cell(csv, "Mandat")).toBe("Édité, non signé");
      expect(cell(customersCsv([company()], { billing: [readiness()] }), "Mandat")).toBe("Aucun");
    });

    it("facture un site à son principal, avec le règlement du principal", () => {
      const csv = customersCsv(
        [
          company({ id: "site" }),
          company({ id: "head", enseigne: "Le Groupe", grantedTerms: ["monthly"] }),
        ],
        {
          billing: [readiness({ companyId: "site", payerCompanyId: "head", paysByTransfer: true })],
        },
      );

      expect(cell(csv, "Facturé à")).toBe("Le Groupe");
      expect(cell(csv, "Règlement")).toBe("Au compte, par virement");
    });

    it("dit qu'un restaurant maison ne se facture pas", () => {
      const csv = customersCsv([company()], { billing: [readiness({ inHouse: true })] });

      expect(cell(csv, "Facturable")).toBe("Non");
      expect(cell(csv, "Ce qui manque pour facturer")).toContain("Restaurant maison");
    });
  });
});
