import { companyDisplayName } from "@lfd/contracts";

import type { Prisma } from "../../../../platform/database/client/client.js";
import type { PrismaService } from "../../../../platform/database/prisma.service.js";
import {
  readsBilling,
  standingRole,
  type CompanyStanding,
  type StandingCompanyStatus,
  type StandingPrincipal,
} from "../domain/company-standing.js";
import type { StandingRole } from "../domain/standing-role.js";
import { isCompanyClosed } from "../domain/company-closure.js";
import { openCompanyWhere } from "./open-company.js";
import { openingMembership, staffBuyerMembership } from "./opening-membership.js";

/** Le seul statut d'un principal qui ouvre ses sites. */
const ACTIVE = "active";
/** Le statut d'un site qui ferme l'héritage (R1, R6). */
const SUSPENDED = "suspended";

/**
 * La membership d'une personne au principal qui OUVRE ses sites : acceptée —
 * une invitation vivante non acceptée n'ouvre rien au-delà de sa société
 * (C1, §7.2) —, quel que soit son rôle (Hugo, 2026-11-27).
 */
function heirMembership(userId: string): Prisma.MembershipWhereInput {
  return { userId, acceptedAt: { not: null } };
}

/**
 * **Les sites qu'une personne atteint par héritage**, en condition de requête
 * — la même règle que {@link readCompanyStanding}, pour les lectures en liste
 * (« Mes commandes » du principal, sociétés atteignables). Site ouvert et non
 * suspendu, principal ouvert et `active`, membership du principal acceptée.
 */
export function inheritedSiteWhere(userId: string): Prisma.CompanyWhereInput {
  return {
    AND: [openCompanyWhere(), { status: { not: SUSPENDED } }],
    parentCompany: {
      AND: [openCompanyWhere()],
      status: ACTIVE,
      memberships: { some: heirMembership(userId) },
    },
  };
}

/**
 * **LA requête du rôle effectif d'une personne dans une société** (plan
 * `documentation/comptes-client/entrer-dans-ses-sites.md`, « Une seule requête de rôle effectif »). Tout
 * lecteur de rôle du bloc commerce la lit — `lint:company-role-readers`
 * refuse les autres.
 *
 * Une lecture, deux sources :
 * - la membership **propre** qui ouvre (`openingMembership` : acceptée, ou
 *   invitation vivante) ;
 * - l'**héritage** du principal ACTUEL de la société (`parent_company_id` relu
 *   à chaque requête, R6) : membership au principal acceptée, tout rôle,
 *   principal `active`, site non suspendu. Une membership de site ne donne
 *   rien sur le principal ni sur les frères (R3) : seul le parent de la
 *   société visée est lu, jamais ses enfants.
 *
 * `now` vient du `Clock` de l'appelant.
 *
 * @returns la place de la personne, ou `null` : ni propre ni héritée.
 */
export async function readCompanyStanding(
  prisma: PrismaService,
  now: Date,
  userId: string,
  companyId: string,
  // `staff_entry` : la personne à qui l'équipe PORTE une commande — tout
  // rattachement non désactivé (`staffBuyerMembership`). Par défaut, la règle
  // d'accès : accepté, ou invitation vivante.
  scope: "access" | "staff_entry" = "access",
): Promise<CompanyStanding | null> {
  const company = await prisma.company.findUnique({
    where: { id: companyId },
    select: {
      status: true,
      archivedAt: true,
      memberships: {
        where: {
          userId,
          ...(scope === "staff_entry" ? staffBuyerMembership() : openingMembership(now)),
        },
        select: { role: true, acceptedAt: true },
      },
      parentCompany: {
        select: {
          id: true,
          status: true,
          archivedAt: true,
          enseigne: true,
          raisonSociale: true,
          memberships: { where: heirMembership(userId), select: { role: true } },
        },
      },
    },
  });
  return company === null ? null : standingFromRow(company);
}

/** La ligne que {@link readCompanyStanding} lit, réduite à ce que la règle décide. */
export interface StandingRow {
  readonly status: StandingCompanyStatus;
  readonly archivedAt: Date | null;
  readonly memberships: readonly {
    readonly role: StandingRole;
    readonly acceptedAt: Date | null;
  }[];
  readonly parentCompany: {
    readonly id: string;
    readonly status: StandingCompanyStatus;
    readonly archivedAt: Date | null;
    readonly enseigne: string;
    readonly raisonSociale: string;
    /** Déjà filtrées par {@link heirMembership} : acceptées. */
    readonly memberships: readonly { readonly role: StandingRole }[];
  } | null;
}

/**
 * La règle sur la ligne lue, pure — éprouvée branche par branche sans base.
 * Une société fermée (`isCompanyClosed` : supprimée ou résiliée) n'ouvre rien,
 * ni en propre ni par héritage. L'héritage exige en plus un principal ouvert et
 * `active`, et un site non suspendu (R1) ; une membership propre ne dépend ni
 * de l'un ni de l'autre.
 */
export function standingFromRow(row: StandingRow): CompanyStanding | null {
  if (isCompanyClosed(row)) {
    return null;
  }
  const ownRow = row.memberships[0];
  const own = ownRow?.role ?? null;
  const parent = row.parentCompany;
  const parentRole = parent?.memberships[0]?.role;
  const via: StandingPrincipal | null =
    parent !== null &&
    parentRole !== undefined &&
    parent.status === ACTIVE &&
    !isCompanyClosed(parent) &&
    row.status !== SUSPENDED
      ? { companyId: parent.id, name: companyDisplayName(parent), role: parentRole }
      : null;
  if (own === null && via === null) {
    return null;
  }
  return {
    companyStatus: row.status,
    own,
    ownAccepted: ownRow !== undefined && ownRow.acceptedAt !== null,
    via,
  };
}

/** Une société où la personne est rattachée EN DIRECT, telle que {@link standingsAmongOwn} la lit. */
export interface OwnCompanyRow {
  readonly role: StandingRole;
  readonly acceptedAt: Date | null;
  readonly company: {
    readonly id: string;
    readonly status: StandingCompanyStatus;
    readonly archivedAt: Date | null;
    readonly parentCompanyId: string | null;
    readonly enseigne: string;
    readonly raisonSociale: string;
  };
}

/**
 * La place d'une personne dans chacune de ses sociétés propres, sans requête
 * de plus : le principal d'un site, si elle en est membre, est lui-même dans
 * la liste. Même règle que {@link readCompanyStanding}, par
 * {@link standingFromRow}.
 *
 * @param rows TOUS les rattachements ouvrants de la personne à des sociétés
 *   ouvertes — une liste partielle ferait taire un héritage.
 */
export function standingsAmongOwn(
  rows: readonly OwnCompanyRow[],
): ReadonlyMap<string, CompanyStanding> {
  const byCompany = new Map(rows.map((row) => [row.company.id, row]));
  const standings = new Map<string, CompanyStanding>();
  for (const { role, acceptedAt, company } of rows) {
    const parent =
      company.parentCompanyId === null ? undefined : byCompany.get(company.parentCompanyId);
    const standing = standingFromRow({
      status: company.status,
      archivedAt: company.archivedAt,
      memberships: [{ role, acceptedAt }],
      parentCompany:
        parent === undefined
          ? null
          : {
              ...parent.company,
              // Une invitation non acceptée au principal n'ouvre aucun site.
              memberships: parent.acceptedAt === null ? [] : [{ role: parent.role }],
            },
    });
    if (standing !== null) {
      standings.set(company.id, standing);
    }
  }
  return standings;
}

/** Un site atteint par héritage seulement, tel que le sélecteur le liste. */
export interface ReachableSite {
  readonly companyId: string;
  readonly name: string;
  readonly via: StandingPrincipal;
  /** Le rôle EFFECTIF de la personne dans le site ({@link standingRole}), plafonné à `admin`. */
  readonly role: StandingRole;
  /**
   * Lit-elle factures, impayés et compte bancaire du site ? Oui pour le
   * détenteur ou au `billing` du principal (`readsBilling` du domaine).
   */
  readonly readsBilling: boolean;
}

/**
 * Les sites qu'une personne atteint **par héritage seul** — ceux où elle a
 * déjà une membership qui ouvre sont ses sociétés propres, listées comme
 * telles (R5). Ordonnés par principal puis par nom : un ordre stable.
 */
export async function readReachableSites(
  prisma: PrismaService,
  now: Date,
  userId: string,
): Promise<readonly ReachableSite[]> {
  const rows = await prisma.company.findMany({
    where: {
      ...inheritedSiteWhere(userId),
      memberships: { none: { userId, ...openingMembership(now) } },
    },
    select: {
      id: true,
      status: true,
      enseigne: true,
      raisonSociale: true,
      parentCompany: {
        select: {
          id: true,
          enseigne: true,
          raisonSociale: true,
          memberships: { where: heirMembership(userId), select: { role: true } },
        },
      },
    },
    orderBy: [{ parentCompanyId: "asc" }, { enseigne: "asc" }, { id: "asc" }],
  });
  return rows.flatMap((row) => {
    const parent = row.parentCompany;
    const role = parent?.memberships[0]?.role;
    if (parent === null || role === undefined) {
      return [];
    }
    const via: StandingPrincipal = { companyId: parent.id, name: companyDisplayName(parent), role };
    // Atteint par héritage SEUL : aucune membership propre, par la requête même.
    const standing: CompanyStanding = {
      companyStatus: row.status,
      own: null,
      ownAccepted: false,
      via,
    };
    const effective = standingRole(standing);
    if (effective === null) {
      return [];
    }
    return [
      {
        companyId: row.id,
        name: companyDisplayName(row),
        via,
        role: effective,
        readsBilling: readsBilling(standing),
      },
    ];
  });
}
