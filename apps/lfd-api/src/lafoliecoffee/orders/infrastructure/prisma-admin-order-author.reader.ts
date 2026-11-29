import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import { Clock } from "../../../platform/time/clock.js";
import { companyDisplayName } from "../../account/domain/services/company-display-name.js";
import { standingRole } from "../../shared/company-standing/domain/company-standing.js";
import { readCompanyStanding } from "../../shared/company-standing/infrastructure/read-company-standing.js";
import {
  AdminOrderAuthorReader,
  type AdminOrderAuthor,
  type OrderActor,
  type OrderCustomerActor,
  type OrderTrailStep,
} from "../domain/ports/admin-order-author.reader.js";

const NAMES = { enseigne: true, raisonSociale: true } as const;

const AUTHOR_SELECT = {
  placedByStaffId: true,
  status: true,
  companyId: true,
  cancelledAt: true,
  cancelledBy: true,
  cancelledByKind: true,
  cancelledByUserId: true,
  placedBy: {
    select: { id: true, firstName: true, lastName: true, email: true, phone: true },
  },
  company: {
    select: { id: true, ...NAMES, parentCompany: { select: NAMES } },
  },
  revisions: {
    orderBy: { revisedAt: "asc" },
    select: { revisedAt: true, revisedByKind: true, revisedByUserId: true, revisedByStaffId: true },
  },
} as const;

/** Une société telle que l'avancement la dit : l'enseigne, et le site s'il en est un. */
interface CompanyPlace {
  readonly id: string;
  readonly enseigne: string;
  readonly site: string | null;
}

/**
 * Une lecture du commerce : la personne (`placedBy`), la société, et la trace
 * des gestes — les révisions, l'annulation. Les colonnes vides (`phone`,
 * `enseigne` valent `""` par défaut) deviennent `null` : l'écran n'a pas à
 * savoir qu'une chaîne vide veut dire « rien ».
 *
 * Le rôle d'un client se lit AUJOURD'HUI par la requête partagée
 * (`readCompanyStanding`, propre ou hérité du principal) : le rattachement
 * n'est pas figé avec le geste. Une personne qui n'y est plus rattachée se
 * dit sans rôle, jamais avec un rôle deviné.
 */
@Injectable()
export class PrismaAdminOrderAuthorReader extends AdminOrderAuthorReader {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
  ) {
    super();
  }

  async authorOf(orderId: string): Promise<AdminOrderAuthor | null> {
    const row = await this.prisma.order.findUnique({
      where: { id: orderId },
      select: AUTHOR_SELECT,
    });
    if (row === null) {
      return null;
    }
    const place = placeOf(row.company);
    const customers = await this.customersOf(
      [
        row.placedBy.id,
        row.cancelledByUserId,
        ...row.revisions.map((entry) => entry.revisedByUserId),
      ],
      place,
    );
    const customer = (userId: string | null): OrderActor =>
      (userId === null ? undefined : customers.get(userId)) ?? anonymousCustomer(place);
    return {
      placedByStaffId: row.placedByStaffId,
      customer: {
        userId: row.placedBy.id,
        firstName: row.placedBy.firstName,
        lastName: row.placedBy.lastName,
        email: row.placedBy.email,
        phone: blankToNull(row.placedBy.phone),
      },
      company:
        row.company === null
          ? null
          : {
              id: row.company.id,
              raisonSociale: row.company.raisonSociale,
              enseigne: blankToNull(row.company.enseigne),
            },
      trail: {
        placedBy:
          row.placedByStaffId === null
            ? customer(row.placedBy.id)
            : { kind: "staff", staffId: row.placedByStaffId },
        revisions: row.revisions.map((entry) => ({
          at: entry.revisedAt,
          by:
            entry.revisedByKind === "staff"
              ? { kind: "staff", staffId: entry.revisedByStaffId }
              : customer(entry.revisedByUserId),
        })),
        cancellation: row.status === "cancelled" ? cancellationOf(row, customer) : null,
      },
    };
  }

  /** Chaque client nommé, avec son rôle d'aujourd'hui dans la société de la commande. */
  private async customersOf(
    ids: readonly (string | null)[],
    place: CompanyPlace | null,
  ): Promise<ReadonlyMap<string, OrderCustomerActor>> {
    const userIds = [...new Set(ids.filter((id): id is string => id !== null))];
    const users = await this.prisma.user.findMany({
      where: { id: { in: userIds } },
      select: { id: true, firstName: true, lastName: true, email: true },
    });
    const now = this.clock.now();
    const actors = await Promise.all(
      users.map(async (user): Promise<readonly [string, OrderCustomerActor]> => {
        const standing =
          place === null
            ? null
            : await readCompanyStanding(this.prisma, now, user.id, place.id, "staff_entry");
        const name = `${user.firstName} ${user.lastName}`.trim();
        return [
          user.id,
          {
            kind: "customer",
            name: name === "" ? blankToNull(user.email) : name,
            role: standingRole(standing),
            enseigne: place?.enseigne ?? null,
            site: place?.site ?? null,
          },
        ];
      }),
    );
    return new Map(actors);
  }
}

/** L'annulation : l'équipe, un client (un invité est un client), ou personne. */
function cancellationOf(
  row: {
    readonly cancelledAt: Date | null;
    readonly cancelledBy: string | null;
    readonly cancelledByKind: string | null;
    readonly cancelledByUserId: string | null;
  },
  customer: (userId: string | null) => OrderActor,
): OrderTrailStep {
  const kind = row.cancelledByKind;
  if (kind === "customer" || kind === "guest") {
    return { at: row.cancelledAt, by: customer(row.cancelledByUserId) };
  }
  if (kind === "staff" || row.cancelledBy !== null) {
    return { at: row.cancelledAt, by: { kind: "staff", staffId: row.cancelledBy } };
  }
  return { at: row.cancelledAt, by: { kind: "automatic" } };
}

/** Un client que la base ne nomme plus : ni nom ni rôle, la société seulement. */
function anonymousCustomer(place: CompanyPlace | null): OrderCustomerActor {
  return {
    kind: "customer",
    name: null,
    role: null,
    enseigne: place?.enseigne ?? null,
    site: place?.site ?? null,
  };
}

/** Pour un site, l'enseigne est celle du principal et le site se nomme. */
function placeOf(
  company: {
    readonly id: string;
    readonly enseigne: string;
    readonly raisonSociale: string;
    readonly parentCompany: { readonly enseigne: string; readonly raisonSociale: string } | null;
  } | null,
): CompanyPlace | null {
  if (company === null) {
    return null;
  }
  const own = companyDisplayName(company);
  return company.parentCompany === null
    ? { id: company.id, enseigne: own, site: null }
    : { id: company.id, enseigne: companyDisplayName(company.parentCompany), site: own };
}

function blankToNull(value: string): string | null {
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}
