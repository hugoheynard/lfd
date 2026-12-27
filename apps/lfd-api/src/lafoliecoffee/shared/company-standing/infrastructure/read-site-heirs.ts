import type { PrismaService } from "../../../../platform/database/prisma.service.js";
import { standingRole, type StandingPrincipal } from "../domain/company-standing.js";
import type { StandingRole } from "../domain/standing-role.js";
import { standingFromRow } from "./read-company-standing.js";

/** Une personne du principal, et la place qu'elle tient dans le site. */
export interface SiteHeir {
  readonly userId: string;
  readonly email: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly phone: string;
  /** Le rôle hérité, plafonné à `admin`. */
  readonly role: StandingRole;
  readonly status: "active";
  /** Quand elle a rejoint le PRINCIPAL. */
  readonly joinedAt: Date;
  readonly via: Pick<StandingPrincipal, "companyId" | "name">;
}

/**
 * **Les personnes qui atteignent un site par son principal** — la même règle
 * que `readCompanyStanding`, lue depuis la société au lieu de la personne :
 * chaque rattachement passe par {@link standingFromRow}, qui décide seul.
 *
 * Acceptée au principal, comme pour l'héritage ; compte actif en plus, parce
 * qu'on la propose à l'équipe et qu'un compte désactivé ne porte plus rien.
 *
 * Le détenteur du principal d'abord, puis par ancienneté.
 */
export async function readSiteHeirs(
  prisma: PrismaService,
  companyId: string,
): Promise<readonly SiteHeir[]> {
  const site = await prisma.company.findUnique({
    where: { id: companyId },
    select: {
      status: true,
      archivedAt: true,
      parentCompany: {
        select: {
          id: true,
          status: true,
          archivedAt: true,
          enseigne: true,
          raisonSociale: true,
          memberships: {
            where: { acceptedAt: { not: null }, user: { status: "active" } },
            select: {
              role: true,
              createdAt: true,
              user: {
                select: { id: true, email: true, firstName: true, lastName: true, phone: true },
              },
            },
            orderBy: [{ role: "asc" }, { createdAt: "asc" }],
          },
        },
      },
    },
  });
  const parent = site?.parentCompany ?? null;
  if (site === null || parent === null) {
    return [];
  }
  return parent.memberships.flatMap(({ role, createdAt, user }) => {
    const standing = standingFromRow({
      status: site.status,
      archivedAt: site.archivedAt,
      memberships: [],
      parentCompany: { ...parent, memberships: [{ role }] },
    });
    const inherited = standingRole(standing);
    const via = standing?.via ?? null;
    if (inherited === null || via === null) {
      return [];
    }
    return [
      {
        userId: user.id,
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        phone: user.phone,
        role: inherited,
        status: "active" as const,
        joinedAt: createdAt,
        via: { companyId: via.companyId, name: via.name },
      },
    ];
  });
}
