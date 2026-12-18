import { kbisAgeOf, type KbisAge } from "@lfd/backoffice-contracts";
import type { AdminCompanyView, WindowMode } from "@lfd/contracts";

import { csvEuros, csvQuoted } from "../../../../platform/csv/csv-cells.js";
import type { CustomerBillingReadiness } from "../../../accounting/domain/ports/customer-billing-readiness.reader.js";
import type { InvoiceIssuanceBlockerCode } from "../../../accounting/domain/services/invoice-issuance-blockers.js";
import type { CompanyOrderActivity } from "../../../orders/domain/ports/company-order-activity.reader.js";
import type { CompanyDeliveryTiming } from "../ports/delivery-timings.reader.js";
import { deliveryHoursWording, deliveryModeWording } from "./delivery-timing-wording.js";

/** Ce que dit la colonne « E-mail » d'une fiche sans adresse. */
const NO_EMAIL = "sans e-mail";

/**
 * Le portefeuille client, **en CSV** : qui est le client, ce qu'il commande,
 * comment il est livré, où en est son KBIS, et de quel compte il dépend.
 *
 * Mêmes trois décisions de format que l'export du catalogue, et pour les mêmes
 * raisons : point-virgule (Excel FR lit une virgule comme un séparateur
 * décimal), BOM UTF-8 (sans lui « Boulangerie Crémière » devient illisible), et
 * CRLF. Le BOM est écrit `\uFEFF` : un caractère invisible dans un fichier
 * source se déplace et se perd sans qu'on le voie.
 *
 * ## Ce qu'il ne porte PAS, et c'est délibéré
 *
 * Ni adresse de livraison, ni membres de l'espace client. Ce fichier part par
 * courriel, se copie sur des clés, se retrouve dans des dossiers partagés —
 * chaque donnée personnelle qu'on y met est une donnée qu'on répand.
 * L'interlocuteur, son e-mail et le téléphone du détenteur y sont, pour
 * appeler (le téléphone : décidé par Hugo le 2026-12-18) ; une adresse de
 * livraison n'y est que par son NOM, jamais sa rue.
 *
 * Un export « au cas où » est la façon habituelle dont une base client sort
 * d'une entreprise.
 */
const SEPARATOR = ";";
const BOM = "\uFEFF";
const PERCENT = 100;
/** De « Facturé à » à « Mandat signé scanné ». */
const BILLING_COLUMNS = 8;

const HEADERS = [
  "Référence",
  "Raison sociale",
  "Enseigne",
  "Forme juridique",
  "SIRET",
  "SIREN",
  "TVA intracom.",
  "Statut",
  "Délais accordés",
  "Contact",
  "E-mail",
  "Téléphone du détenteur",
  "Créé le",
  "Activé le",
  "Sous-compte",
  "Compte principal",
  "Nombre de commandes",
  "Retraits",
  "Livraisons",
  "Commandes prises par l'équipe",
  "% prises par l'équipe",
  "CA total HT",
  "CA total TTC",
  "Adresses de livraison",
  "Mode de livraison",
  "Horaires de livraison",
  "Kbis",
  "Kbis délivré le",
  "Âge du Kbis",
  "Facturé à",
  "Facturable",
  "Ce qui manque pour facturer",
  "Règlement",
  "RIB",
  "Mandat",
  "Mandat signé le",
  "Mandat signé scanné",
] as const;

const KBIS_AGE: Readonly<Record<KbisAge, string>> = {
  fresh: "Moins de 3 mois",
  aging: "Plus de 3 mois",
  stale: "Plus d'un an, à redemander",
  undated: "Date inconnue",
};

/**
 * Les manques propres au CLIENT, en court : la case se lit dans un tableur. Un
 * autre code tient à notre société, et garde la phrase de l'émission.
 */
const CUSTOMER_GAPS: Partial<Readonly<Record<InvoiceIssuanceBlockerCode, string>>> = {
  buyer_unknown: "payeur introuvable",
  buyer_siren_missing: "SIREN",
  buyer_vat_missing: "numéro de TVA",
  buyer_address_missing: "adresse de facturation",
  buyer_country_unknown: "pays de l'adresse de facturation",
};

/** Ce que l'export réunit autour des sociétés. */
export interface CustomersCsvSource {
  readonly companies: readonly AdminCompanyView[];
  readonly activity: readonly CompanyOrderActivity[];
  readonly billing: readonly CustomerBillingReadiness[];
  readonly timings: readonly CompanyDeliveryTiming[];
  /** Le réglage général, celui d'une adresse qui n'a pas le sien. */
  readonly generalWindowMode: WindowMode;
  /** Le jour de Paris, `AAAA-MM-JJ` : l'âge d'un KBIS se compte depuis lui. */
  readonly today: string;
}

/** Les statuts, dits en français — le fichier est lu par un humain. */
const STATUS: Readonly<Record<string, string>> = {
  pending: "En attente",
  active: "Actif",
  suspended: "Suspendu",
  terminated: "Résilié",
};

/** Les délais de règlement, dits en français. */
const TERMS: Readonly<Record<string, string>> = {
  monthly: "Paiement au compte",
};

export function customersCsv(source: CustomersCsvSource): string {
  const activityOf = new Map(source.activity.map((entry) => [entry.companyId, entry]));
  const billingOf = new Map(source.billing.map((entry) => [entry.companyId, entry]));
  const companyOf = new Map(source.companies.map((company) => [company.id, company]));
  const nameOf = new Map(source.companies.map((company) => [company.id, usualName(company)]));
  const lines = source.companies.map((company) =>
    [
      ...identityCells(company),
      ...hierarchyCells(company, nameOf),
      ...activityCells(activityOf.get(company.id)),
      ...deliveryCells(
        source.timings.filter((timing) => timing.companyId === company.id),
        source.generalWindowMode,
      ),
      ...kbisCells(company, source.today),
      ...billingCells(company, billingOf.get(company.id), companyOf),
    ].join(SEPARATOR),
  );
  return BOM + [HEADERS.join(SEPARATOR), ...lines].join("\r\n") + "\r\n";
}

function identityCells(company: AdminCompanyView): readonly string[] {
  return [
    csvQuoted(company.reference),
    csvQuoted(company.raisonSociale),
    csvQuoted(company.enseigne),
    csvQuoted(company.formeJuridique),
    // Le SIRET est un IDENTIFIANT, pas un nombre : sans guillemets, un tableur
    // le lit en notation scientifique et « 81245678900021 » devient
    // « 8,12457E+13 ». C'est la panne la plus courante d'un CSV, et la plus
    // silencieuse.
    csvQuoted(company.siret),
    csvQuoted(company.siren),
    csvQuoted(company.vatNumber),
    csvQuoted(STATUS[company.status] ?? company.status),
    // Vide plutôt que « aucun » : la colonne dit ce qui a été ACCORDÉ, et un
    // mot dans une case vide se filtre mal dans un tableur.
    csvQuoted(company.grantedTerms.map((term) => TERMS[term] ?? term).join(" + ")),
    csvQuoted(`${company.primaryContact.firstName} ${company.primaryContact.lastName}`.trim()),
    // « sans e-mail » plutôt qu'une case vide : une fiche du comptoir peut
    // n'avoir pas d'adresse, et une case vide se lirait comme un oubli.
    csvQuoted(company.primaryContact.email.trim() === "" ? NO_EMAIL : company.primaryContact.email),
    // Entre guillemets : sans eux, un tableur perd le zéro de tête.
    csvQuoted(holderPhoneOf(company)),
    day(company.createdAt),
    // Vide, et non la date de création : un compte jamais activé n'a pas de date
    // d'activation, et y recopier autre chose ferait compter des clients qui
    // n'en sont pas.
    company.activatedAt === null ? "" : day(company.activatedAt),
  ];
}

/** Un principal supprimé n'est plus dans la liste : son enseigne seule le nomme. */
function hierarchyCells(
  company: AdminCompanyView,
  nameOf: ReadonlyMap<string, string>,
): readonly string[] {
  const { parent } = company;
  return parent === null
    ? ["Non", ""]
    : ["Oui", csvQuoted(nameOf.get(parent.id) ?? parent.enseigne)];
}

/** Sans commande, la part de l'équipe est vide : 0 % dirait que le client commande seul. */
function activityCells(activity: CompanyOrderActivity | undefined): readonly string[] {
  if (activity === undefined || activity.orders === 0) {
    return ["0", "0", "0", "0", "", csvEuros(0), csvEuros(0)];
  }
  return [
    String(activity.orders),
    String(activity.pickups),
    String(activity.deliveries),
    String(activity.placedByStaff),
    String(Math.round((activity.placedByStaff * PERCENT) / activity.orders)),
    csvEuros(activity.revenueHtCents),
    csvEuros(activity.revenueTtcCents),
  ];
}

/** Une seule adresse se dit sans son nom ; plusieurs se nomment, dans le même ordre. */
function deliveryCells(
  addresses: readonly CompanyDeliveryTiming[],
  general: WindowMode,
): readonly string[] {
  const named = (wording: typeof deliveryModeWording): string =>
    addresses
      .flatMap((address) => {
        const text = wording(address, general);
        return text === "" ? [] : [addresses.length === 1 ? text : `${address.label} : ${text}`];
      })
      .join(" | ");
  return [
    String(addresses.length),
    csvQuoted(named(deliveryModeWording)),
    csvQuoted(named(deliveryHoursWording)),
  ];
}

/** L'identité légale d'un site facturé à son principal est celle du principal. */
function kbisCells(company: AdminCompanyView, today: string): readonly string[] {
  const { kbis } = company;
  if (kbis === null) {
    const carried = company.legalIdentityCarriedByParent === true;
    return [csvQuoted(carried ? "Porté par le compte principal" : "Absent"), "", ""];
  }
  if (!kbis.certified) {
    return [csvQuoted("Déposé, à vérifier"), "", ""];
  }
  return [
    csvQuoted("Vérifié"),
    kbis.issuedOn ?? "",
    csvQuoted(KBIS_AGE[kbisAgeOf(kbis.issuedOn, today)]),
  ];
}

/**
 * Facturable et encaissable sont deux questions : un client peut recevoir sa
 * facture sans qu'on puisse encore le prélever.
 */
function billingCells(
  company: AdminCompanyView,
  billing: CustomerBillingReadiness | undefined,
  companyOf: ReadonlyMap<string, AdminCompanyView>,
): readonly string[] {
  if (billing === undefined) {
    return Array.from({ length: BILLING_COLUMNS }, () => "");
  }
  const payer = companyOf.get(billing.payerCompanyId) ?? company;
  if (billing.inHouse) {
    return [
      csvQuoted(usualName(payer)),
      "Non",
      csvQuoted("Restaurant maison : récapitulatif, pas de facture"),
      ...Array.from({ length: BILLING_COLUMNS - 3 }, () => ""),
    ];
  }
  const { mandate, hasBankAccount } = billing.papers;
  return [
    csvQuoted(usualName(payer)),
    billing.blockers.length === 0 ? "Oui" : "Non",
    csvQuoted(
      billing.blockers.map(({ code, message }) => CUSTOMER_GAPS[code] ?? message).join(", "),
    ),
    csvQuoted(settlementWording(payer, billing.paysByTransfer)),
    hasBankAccount ? "Oui" : "Non",
    csvQuoted(mandateWording(mandate)),
    mandate?.signedOn ?? "",
    mandate === null ? "" : mandate.scanned ? "Oui" : "Non",
  ];
}

/** Le crédit est celui du payeur ; sans crédit, chaque commande se paie par carte. */
function settlementWording(payer: AdminCompanyView, paysByTransfer: boolean): string {
  if (payer.grantedTerms.length === 0) {
    return "Carte à la commande";
  }
  if (paysByTransfer) {
    return "Au compte, par virement";
  }
  return payer.directDebitBlocked ? "Prélèvement bloqué, carte" : "Au compte, par prélèvement";
}

function mandateWording(mandate: CustomerBillingReadiness["papers"]["mandate"]): string {
  if (mandate === null) {
    return "Aucun";
  }
  return mandate.state === "signed" ? "Signé" : "Édité, non signé";
}

/**
 * Le téléphone du compte détenteur, celui de la fiche à défaut — la règle de
 * l'adresse du détenteur (`holderEmailOf`) : le compte d'abord.
 */
function holderPhoneOf(company: AdminCompanyView): string {
  const own = company.owner?.phone?.trim() ?? "";
  return own === "" ? company.primaryContact.phone : own;
}

function usualName(company: AdminCompanyView): string {
  return company.enseigne === "" ? company.raisonSociale : company.enseigne;
}

/**
 * Un instant ISO → un jour, `AAAA-MM-JJ`.
 *
 * La partie date de l'ISO est prise TELLE QUELLE, sans conversion de fuseau :
 * ce fichier sert à retrouver un dossier, pas à dater une écriture à l'heure
 * près. Convertir vers Paris ferait basculer d'un jour les comptes ouverts après
 * 22 h — et personne ne verrait pourquoi.
 */
function day(iso: string): string {
  return iso.slice(0, 10);
}
