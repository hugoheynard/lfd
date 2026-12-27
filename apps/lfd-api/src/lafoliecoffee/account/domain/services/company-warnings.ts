import type { CompanyWarning, CompanyWarningKind } from "@lfd/contracts";

/**
 * Ce que le calcul a besoin de savoir d'une société. **Pas** la fiche complète :
 * la galerie se calcule sur les 250 lignes de la liste, et charger le carnet de
 * contacts et les adresses de chacune pour afficher un bandeau serait payer très
 * cher un signal.
 */
export interface WarningInput {
  readonly status: string;
  readonly createdAt: Date;
  /** Raison sociale + forme + SIRET : de quoi facturer. */
  readonly hasLegalIdentity: boolean;
  /** Un détenteur est rattaché (son adresse suffit à le dire). */
  readonly hasHolder: boolean;
  readonly hasBillingAddress: boolean;
  /** Un règlement différé a été accordé — donc on prélèvera. */
  readonly hasGrantedTerms: boolean;
  readonly hasActiveMandate: boolean;
  /**
   * Le payeur (lui-même, ou le principal qu'il suit en `billing`) règle par
   * virement chez toutes les entités : ni RIB ni mandat ne lui servent.
   */
  readonly collectsByTransfer: boolean;
  /** Quelqu'un a choisi comment le payeur règle son compte, programmé compris. */
  readonly meansChosen: boolean;
  /**
   * Il suit `billing` d'un principal : c'est le principal qui est facturé, et
   * lui qui porte le crédit, le mandat et le moyen d'encaissement.
   */
  readonly billedByParent: boolean;
  /** Déposé le… `null` si aucun extrait. */
  readonly kbisUploadedAt: Date | null;
  readonly kbisCertifiedAt: Date | null;
  /**
   * Sous-compte qui suit `billing` d'un principal ACTIF : son identité légale
   * et son détenteur sont ceux du principal (sous-comptes §2.1 bis). La
   * même règle que `activationGate` — il ne doit pas afficher bloqué ce que la
   * porte laisserait passer.
   */
  readonly legalIdentityCarriedByParent: boolean;
  /** Les adresses de livraison vivantes (non archivées) du carnet. */
  readonly deliveryAddressCount: number;
  /**
   * Le plus ancien devis de période qui attend son numéro d'engagement chez ce
   * PAYEUR, daté du rangement de sa version courante ; `null` sans devis en
   * attente. Le devis ne range pas sa date d'envoi : le rangement déclenche
   * l'envoi automatique, et un renvoi de la même version ne le date pas.
   */
  readonly awaitingQuoteSince: Date | null;
}

/**
 * Au-delà de ce délai, un compte en attente n'attend plus : il traîne.
 *
 * Deux semaines, parce que c'est le temps qu'il faut à un client pour retrouver
 * son KBIS entre deux fournées — en dessous, on transformerait le rythme normal
 * d'un commerçant en alerte.
 */
const ATTENTE_JOURS = 14;

/**
 * Au-delà de ce délai, un devis de période sans numéro d'engagement n'est plus
 * un délai de traitement de l'organisme : il faut le relancer (plan
 * `plan-clients-publics-chorus.md`, § 6 sexies, QD7).
 */
export const PERIOD_QUOTE_WAIT_DAYS = 15;

const JOUR_MS = 24 * 60 * 60 * 1000;

/**
 * L'ordre dans lequel ils se présentent, du plus coûteux au moins pressant.
 *
 * C'est une **décision serveur** et non un tri d'écran : la galerie se parcourt
 * au défilement, sans en-tête de colonne pour rattraper un mauvais classement.
 * Ce qui sort en premier est ce qu'on verra, point.
 */
const URGENCE: readonly CompanyWarningKind[] = [
  "mandat_absent",
  "activation_bloquee",
  // Une facture de période qui ne part pas : de l'argent à l'arrêt.
  "period_quote_awaiting",
  "attente_prolongee",
  "kbis_a_verifier",
  "adresses_multiples",
];

/**
 * Les avertissements d'un dossier — purs, ordonnés, sans effet de bord.
 *
 * ⚠️ **`activation_bloquee` sous-déclare, volontairement.** Il ne lit pas la
 * joignabilité téléphonique : un numéro peut vivre sur n'importe quel
 * interlocuteur, et charger le carnet de 250 sociétés pour un bandeau ne se
 * justifie pas. Conséquence assumée : un dossier dont il ne manque QUE le
 * téléphone n'apparaît pas ici — il apparaît sur sa fiche, où le verdict
 * complet est calculé. On préfère taire un cas que d'en inventer un.
 */
export function companyWarnings(company: WarningInput, now: Date): readonly CompanyWarning[] {
  const found: CompanyWarning[] = [];

  // Un crédit accordé sans moyen de l'encaisser. Pas de date propre : un mandat
  // qui n'existe pas n'a pas d'âge, et dater ça de l'ouverture du compte ferait
  // vieillir un fait qui n'a pas commencé ce jour-là.
  // Un payeur au virement n'a pas besoin de mandat.
  // Un site facturé chez son principal ne le reçoit jamais : le manque, s'il
  // existe, est celui du payeur, et c'est sur SA ligne qu'il apparaît. Le
  // recopier sur chaque site le compterait plusieurs fois dans le menu, pour
  // un seul mandat à poser — et la fiche (`debitSteps`) l'écarte déjà.
  if (
    !company.billedByParent &&
    company.hasGrantedTerms &&
    !company.hasActiveMandate &&
    !company.collectsByTransfer
  ) {
    // Sans moyen choisi, ce n'est pas un RIB qui manque : c'est la décision.
    found.push({
      kind: "mandat_absent",
      since: null,
      ...(company.meansChosen ? {} : { meansToChoose: true as const }),
    });
  }

  if (company.status === "pending") {
    const ownIdentityMissing = !company.hasLegalIdentity || !company.hasHolder;
    const incomplet =
      (ownIdentityMissing || !company.hasBillingAddress) && !company.legalIdentityCarriedByParent;
    if (incomplet) {
      found.push({ kind: "activation_bloquee", since: iso(company.createdAt) });
    }
    if (daysBetween(company.createdAt, now) >= ATTENTE_JOURS) {
      found.push({ kind: "attente_prolongee", since: iso(company.createdAt) });
    }
  }

  // Déposé mais jamais ouvert. Ne bloque rien — c'est bien pour ça qu'il a
  // besoin d'être vu ailleurs que dans une porte.
  if (company.kbisUploadedAt !== null && company.kbisCertifiedAt === null) {
    found.push({ kind: "kbis_a_verifier", since: iso(company.kbisUploadedAt) });
  }

  // Un lieu de plus est un site (décidé par Hugo le 2026-11-14). Un signal,
  // jamais un refus : le carnet admet plusieurs adresses. Pas de date propre —
  // l'âge de la seconde adresse ne dit rien de l'urgence.
  if (company.deliveryAddressCount > 1) {
    found.push({ kind: "adresses_multiples", since: null });
  }

  // Le devis appartient au payeur : un site ne le porte jamais, seule la ligne
  // du payeur l'avertit.
  const quoteSince = company.awaitingQuoteSince;
  if (quoteSince !== null && daysBetween(quoteSince, now) >= PERIOD_QUOTE_WAIT_DAYS) {
    found.push({ kind: "period_quote_awaiting", since: iso(quoteSince) });
  }

  return found.sort(byUrgency);
}

/** Le plus grave d'abord ; à gravité égale, le plus vieux. */
function byUrgency(a: CompanyWarning, b: CompanyWarning): number {
  const rank = URGENCE.indexOf(a.kind) - URGENCE.indexOf(b.kind);
  if (rank !== 0) {
    return rank;
  }
  return (a.since ?? "").localeCompare(b.since ?? "");
}

function daysBetween(from: Date, to: Date): number {
  return Math.floor((to.getTime() - from.getTime()) / JOUR_MS);
}

function iso(date: Date): string {
  return date.toISOString();
}
