import { effectiveRole } from "./effective-role.js";
import type { StandingRole } from "./standing-role.js";

/** Miroir de l'enum Prisma `CompanyStatus` (cf. {@link StandingRole}). */
export type StandingCompanyStatus =
  "pending" | "active" | "suspended" | "terminated" | "counter_opened";

/** Le principal par lequel une personne atteint un site, figé à la lecture. */
export interface StandingPrincipal {
  readonly companyId: string;
  /** Son enseigne, sa raison sociale à défaut. */
  readonly name: string;
  /** Le rôle de la personne au principal, accepté — tout rôle ouvre ses sites. */
  readonly role: StandingRole;
}

/**
 * **La place d'une personne dans une société** — ce que la requête partagée
 * rend (`entrer-dans-ses-sites.md`, « Une seule requête de rôle effectif »). Les deux sources restent
 * séparées : le rôle effectif se calcule à partir d'elles
 * ({@link standingRole}), et la lecture de la facturation n'en lit pas la même
 * chose ({@link billingReadingRole}, Q1).
 */
export interface CompanyStanding {
  /**
   * Le statut de la société visée, lu dans la même requête : un mur qui le
   * demande séparément ouvrirait une fenêtre où l'un est vrai et l'autre plus.
   */
  readonly companyStatus: StandingCompanyStatus;
  /** La membership propre qui ouvre la société, ou `null`. */
  readonly own: StandingRole | null;
  /**
   * Cette membership propre est-elle ACCEPTÉE — et pas seulement une
   * invitation vivante ? Le mur de l'annulation l'exige (C6.2, B2).
   */
  readonly ownAccepted: boolean;
  /** Le principal qui ouvre ce site à la personne, ou `null` (R3 : jamais l'inverse). */
  readonly via: StandingPrincipal | null;
}

/** Le rôle effectif (R2) : le MAX du propre et de l'hérité plafonné à `admin`. */
export function standingRole(standing: CompanyStanding | null): StandingRole | null {
  if (standing === null) {
    return null;
  }
  return effectiveRole(standing.own, standing.via?.role ?? null);
}

/** Les rôles du principal qui lisent la facturation de ses sites. */
const BILLING_HEIRS: ReadonlySet<StandingRole> = new Set<StandingRole>(["owner", "billing"]);

/**
 * Le rôle qui compte pour **lire** les factures, les impayés et le compte
 * bancaire : le détenteur (Q1, Hugo, 2026-10-23) et le `billing` (Hugo,
 * 2026-11-27) du principal les lisent dans ses sites ; un `admin` ou un
 * `orders` hérité non.
 *
 * L'héritier qui lit vaut `billing` — le rôle que les murs de lecture
 * admettent (`invoice-access.ts`, `bank-account-access.ts`) —, et seulement
 * pour LIRE : les gestes sur le compte bancaire lisent la membership propre
 * (`prisma-bank-account-guard.reader.ts`). Seul un `owner` propre garde son
 * rôle.
 *
 * Une personne AUSSI rattachée en direct au site n'y vaut jamais moins qu'au
 * principal (décidé par Hugo le 2026-12-25) : l'`admin` du principal ajouté en
 * `orders` à un site y lit la facturation, comme tout `admin` du site.
 */
export function billingReadingRole(standing: CompanyStanding | null): StandingRole | null {
  if (standing === null) {
    return null;
  }
  const via = standing.via?.role ?? null;
  if (via !== null && BILLING_HEIRS.has(via) && standing.own !== "owner") {
    return "billing";
  }
  return standing.own === null ? null : standingRole(standing);
}

/** Les rôles que les murs de la facturation et du compte bancaire admettent. */
const BILLING_ROLES: ReadonlySet<StandingRole> = new Set<StandingRole>([
  "owner",
  "admin",
  "billing",
]);

/** La personne LIT-elle factures, impayés et compte bancaire ({@link billingReadingRole}) ? */
export function readsBilling(standing: CompanyStanding | null): boolean {
  const role = billingReadingRole(standing);
  return role !== null && BILLING_ROLES.has(role);
}

/**
 * La personne GÈRE-t-elle le compte bancaire et le mandat ? La membership
 * propre seule en décide : l'héritage n'ouvre aucun geste sur le compte
 * prélevé d'un site.
 */
export function managesBank(standing: CompanyStanding | null): boolean {
  const own = standing?.own ?? null;
  return own !== null && BILLING_ROLES.has(own);
}
