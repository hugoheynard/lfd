import { companyDisplayName, type AdminOrderRow } from "@lfd/contracts";
import { Injectable } from "@nestjs/common";

import type { Prisma } from "../../../platform/database/client/client.js";
import { FIRST_SHIPMENT_RANK } from "../../../production/channels/commerce/index.js";
import { PrismaService } from "../../../platform/database/prisma.service.js";
import { CompanySnapshots } from "../../shared/company-snapshot/domain/company-snapshot.js";
import {
  AdminOrderListReader,
  type AdminOrderListCriteria,
  type AdminOrderListSlice,
} from "../domain/ports/admin-order-list.reader.js";
import { orderEntryOriginOf, orderOriginOf } from "../domain/services/order-origin.js";
import { offerMarkOf, settlementRegimeOf } from "../domain/services/settlement-regime.js";
import {
  CUSTOMER_SORT_SELECT,
  DATABASE_ORDER_BY,
  idsByCustomer,
  isCustomerSort,
} from "./admin-order-list-sort.js";
import { viewWhere } from "./admin-order-list-view.where.js";
import { dateColumnOf } from "./date-column.js";
import { customerLabelOf } from "./handover-order.query.js";
import { isMovedToNote } from "../supplement/infrastructure/moved-gesture-order.js";
import {
  catchUpOf,
  GESTURE_SUPPLEMENT_KIND,
} from "../supplement/infrastructure/substitution-of-supplement.select.js";
import { fulfillmentOf, windowOf } from "./order-fulfillment.parse.js";
import {
  customersBarringAccents,
  customersNearlyNamed,
  type NamedCustomers,
} from "./order-search-names.js";
import { pickupLabelOf, siteIdOf } from "./pickup-site.parse.js";

const ADMIN_ROW_SELECT = {
  id: true,
  orderNumber: true,
  status: true,
  cancelledByKind: true,
  cancelledBy: true,
  cancellationObservedCause: true,
  placedOffPlan: true,
  supply: true,
  // Le manque de la commande — son rang 1 —, celui que sa fiche montre et
  // décide (plan E7 reliquat, LB) ; celui d'un reste vient avec L8.
  shortfalls: {
    where: { rank: FIRST_SHIPMENT_RANK },
    select: { reportedAt: true, decidedAt: true },
  },
  paymentStatus: true,
  settlementVenue: true,
  intendedSettlement: true,
  offerNature: true,
  fulfillmentMethod: true,
  requestedDeliveryDate: true,
  clientele: true,
  pickupAddress: true,
  fulfillment: true,
  subtotalCents: true,
  vatCents: true,
  totalCents: true,
  companyId: true,
  fromSubscriptionId: true,
  placedByStaffId: true,
  entryOrigin: true,
  entryShortcut: true,
  createdAt: true,
  externalOrderNumber: true,
  // Le complément d'un geste commercial se dit dans la liste : ses articles sont
  // ceux d'une autre commande.
  supplementOf: { select: { kind: true, originOrder: { select: { orderNumber: true } } } },
  placedBy: { select: { email: true, firstName: true, lastName: true } },
} satisfies Prisma.OrderSelect;

type StoredRow = Prisma.OrderGetPayload<{ select: typeof ADMIN_ROW_SELECT }>;

/** Le nom d'une société, tel que la ligne l'affiche. */
interface CompanyNames {
  readonly raisonSociale: string;
  readonly enseigne: string;
  readonly parentCompany: { readonly raisonSociale: string; readonly enseigne: string } | null;
}

/** La ligne lue, et le nom de sa société pris dans la mémoire. */
type AdminRow = StoredRow & { readonly company: CompanyNames | null };

/**
 * La liste staff, ordonnée `createdAt desc, id desc`, en **deux paginations** :
 * par clé (une page lit `limit + 1` lignes strictement après le curseur, la
 * ligne en trop ne sert qu'à dire qu'il en reste), ou **numérotée** (`skip`,
 * depuis le 2026-10-23 : l'écran de la liste se feuillette par numéro, comme
 * Comptes clients). La seconde accepte qu'une commande passée entre deux pages
 * décale d'une ligne : c'est le prix d'un « page 4 sur 12 ».
 *
 * Une seule requête, avec les deux jointures qui nomment le client : la société
 * si elle existe, la personne sinon (`placedBy`, le `User` du commerce — même
 * contexte, aucune frontière franchie). La recherche passe par ces MÊMES
 * jointures : un particulier se trouve par son prénom ou son nom, jamais par
 * une table d'un autre bloc.
 *
 * La recherche ignore la casse et les accents. Les fautes de frappe ne se
 * cherchent que si rien ne répond exactement : les noms ne se lisent alors
 * qu'une fois, et la liste se relit sur les clients trouvés.
 */
@Injectable()
export class PrismaAdminOrderListReader extends AdminOrderListReader {
  constructor(
    private readonly prisma: PrismaService,
    private readonly companies: CompanySnapshots,
  ) {
    super();
  }

  /**
   * Les noms des sociétés d'une page, pris dans la société en mémoire : la
   * liste est relue à chaque changement, et les sociétés ne changent presque
   * jamais. Une société est demandée une fois par page, quel que soit son
   * nombre de commandes.
   */
  private async named(rows: readonly StoredRow[]): Promise<AdminRow[]> {
    const ids = [
      ...new Set(rows.flatMap((row) => (row.companyId === null ? [] : [row.companyId]))),
    ];
    const names = new Map<string, CompanyNames | null>(
      await Promise.all(ids.map(async (id) => [id, await this.namesOf(id)] as const)),
    );
    return rows.map((row) => ({
      ...row,
      company: row.companyId === null ? null : (names.get(row.companyId) ?? null),
    }));
  }

  private async namesOf(companyId: string): Promise<CompanyNames | null> {
    const company = await this.companies.of(companyId);
    if (company === null) {
      return null;
    }
    const parent =
      company.parentCompanyId === null ? null : await this.companies.of(company.parentCompanyId);
    return {
      raisonSociale: company.raisonSociale,
      enseigne: company.enseigne,
      parentCompany:
        parent === null ? null : { raisonSociale: parent.raisonSociale, enseigne: parent.enseigne },
    };
  }

  async page(criteria: AdminOrderListCriteria): Promise<AdminOrderListSlice> {
    const { searchTerms } = criteria;
    const filters = [
      await viewWhere(this.prisma, criteria.view, criteria.today),
      ...whereOf(criteria),
    ];
    if (searchTerms.length === 0) {
      return this.read(filters, criteria);
    }
    const barringAccents = await customersBarringAccents(this.prisma, searchTerms);
    const exact = await this.read(
      [...filters, ...searchTerms.map((term, i) => searchWhere(term, [barringAccents[i]]))],
      criteria,
    );
    if (exact.total > 0) {
      return exact;
    }
    const near = await customersNearlyNamed(this.prisma, searchTerms);
    return near === null
      ? exact
      : this.read(
          [
            ...filters,
            ...searchTerms.map((term, i) => searchWhere(term, [barringAccents[i], near[i]])),
          ],
          criteria,
        );
  }

  private async read(
    filters: Prisma.OrderWhereInput[],
    criteria: AdminOrderListCriteria,
  ): Promise<AdminOrderListSlice> {
    const { sort } = criteria;
    if (isCustomerSort(sort)) {
      return this.pageByCustomer(filters, criteria, sort);
    }
    // Une seule photographie : la page et son total ne doivent pas se lire
    // de part et d'autre d'une commande qui arrive.
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.order.findMany({
        where: { AND: [...filters, ...afterWhere(criteria)] },
        orderBy: DATABASE_ORDER_BY[sort],
        skip: criteria.skip,
        take: criteria.limit + 1,
        select: ADMIN_ROW_SELECT,
      }),
      this.prisma.order.count({ where: { AND: filters } }),
    ]);
    return {
      rows: (await this.named(rows.slice(0, criteria.limit))).map(toAdminRow),
      hasMore: rows.length > criteria.limit,
      total,
    };
  }

  /**
   * Par client : le nom affiché se calcule, la base ne sait pas le ranger.
   * Une lecture des seuls noms de TOUTES les commandes filtrées, rangées en
   * mémoire, puis la page lue par ses identifiants — trois requêtes, quel que
   * soit le nombre de commandes.
   */
  private async pageByCustomer(
    filters: Prisma.OrderWhereInput[],
    criteria: AdminOrderListCriteria,
    sort: Parameters<typeof idsByCustomer>[1],
  ): Promise<AdminOrderListSlice> {
    const names = await this.prisma.order.findMany({
      where: { AND: filters },
      select: CUSTOMER_SORT_SELECT,
    });
    const ordered = idsByCustomer(names, sort);
    const pageIds = ordered.slice(criteria.skip, criteria.skip + criteria.limit);
    const rows = await this.prisma.order.findMany({
      where: { id: { in: [...pageIds] } },
      select: ADMIN_ROW_SELECT,
    });
    const byId = new Map((await this.named(rows)).map((row) => [row.id, row]));
    return {
      rows: pageIds.flatMap((id) => {
        const row = byId.get(id);
        return row === undefined ? [] : [toAdminRow(row)];
      }),
      hasMore: ordered.length > criteria.skip + criteria.limit,
      total: ordered.length,
    };
  }
}

/** Chaque filtre posé, hors recherche, est une clause ; aucune ne s'écrase l'une l'autre. */
function whereOf(criteria: AdminOrderListCriteria): Prisma.OrderWhereInput[] {
  const clauses: Prisma.OrderWhereInput[] = [companyWhere(criteria)];
  if (criteria.totalCents !== null) clauses.push({ totalCents: criteria.totalCents });
  if (criteria.status !== null) clauses.push({ status: criteria.status });
  if (
    criteria.hideCancelled &&
    criteria.status === null &&
    criteria.view !== "abandoned_attempts"
  ) {
    clauses.push({ status: { not: "cancelled" } });
  }
  if (criteria.paymentStatus !== null) clauses.push({ paymentStatus: criteria.paymentStatus });
  // `clientele` nul = commande d'avant la distinction : l'égalité l'écarte des
  // DEUX valeurs, et c'est voulu — on ne la devine pas après coup.
  if (criteria.clientele !== null) clauses.push({ clientele: criteria.clientele });
  if (criteria.method !== null) clauses.push({ fulfillmentMethod: criteria.method });
  if (criteria.placedFrom !== null) clauses.push({ createdAt: { gte: criteria.placedFrom } });
  if (criteria.placedBefore !== null) clauses.push({ createdAt: { lt: criteria.placedBefore } });
  if (criteria.fulfillmentFrom !== null) {
    clauses.push({ requestedDeliveryDate: { gte: dateColumnOf(criteria.fulfillmentFrom) } });
  }
  if (criteria.fulfillmentTo !== null) {
    clauses.push({ requestedDeliveryDate: { lte: dateColumnOf(criteria.fulfillmentTo) } });
  }
  return clauses;
}

/** Strictement après le curseur — hors du total, qui compte toute la liste. */
function afterWhere(criteria: AdminOrderListCriteria): Prisma.OrderWhereInput[] {
  if (criteria.after === null) {
    return [];
  }
  const { placedAt, orderId } = criteria.after;
  return [{ OR: [{ createdAt: { lt: placedAt } }, { createdAt: placedAt, id: { lt: orderId } }] }];
}

/**
 * Le filtre société. Avec `withSubAccounts`, la société ET ses sous-comptes
 * actuels — la structure d'aujourd'hui, pas le payeur à date : l'onglet suit
 * l'activité d'un groupe, il ne compte pas d'argent.
 */
function companyWhere(criteria: AdminOrderListCriteria): Prisma.OrderWhereInput {
  if (criteria.companyId === null) {
    return {};
  }
  if (!criteria.withSubAccounts) {
    return { companyId: criteria.companyId };
  }
  return {
    OR: [{ companyId: criteria.companyId }, { company: { parentCompanyId: criteria.companyId } }],
  };
}

/**
 * Un mot : dans la référence, la référence de commande du client (il appelle
 * avec la sienne), la raison sociale, l'enseigne, le prénom ou le nom — ou une
 * commande de l'un des clients `named`, que `contains` ne sait pas trouver.
 */
function searchWhere(
  term: string,
  named: readonly (NamedCustomers | undefined)[],
): Prisma.OrderWhereInput {
  const contains = { contains: term, mode: "insensitive" } as const;
  return {
    OR: [
      { orderNumber: contains },
      { externalOrderNumber: contains },
      { company: { raisonSociale: contains } },
      { company: { enseigne: contains } },
      { placedBy: { firstName: contains } },
      { placedBy: { lastName: contains } },
      { companyId: { in: named.flatMap((customers) => customers?.companyIds ?? []) } },
      { placedByUserId: { in: named.flatMap((customers) => customers?.userIds ?? []) } },
    ],
  };
}

/**
 * Qui a annulé : `staff` ou `customer` (un invité est un client) ; `null`
 * pour une commande vivante ou une annulation automatique. Une annulation de
 * l'équipe d'avant `cancelled_by_kind` se reconnaît à sa fiche staff.
 */
function cancelledByOf(row: AdminRow): "staff" | "customer" | null {
  if (row.status !== "cancelled") {
    return null;
  }
  if (row.cancelledByKind === "customer" || row.cancelledByKind === "guest") {
    return "customer";
  }
  return row.cancelledByKind === "staff" || row.cancelledBy !== null ? "staff" : null;
}

function toAdminRow(row: AdminRow): AdminOrderRow {
  const shortfall = row.shortfalls[0];
  const catchUp = catchUpOf(row.supplementOf);
  return {
    id: row.id,
    orderNumber: row.orderNumber,
    placedAt: row.createdAt.toISOString(),
    status: row.status,
    cancelledBy: cancelledByOf(row),
    // Hors plan tant qu'elle est `placed` au commerce. Un retirage qui
    // l'inscrit la confirme quand le commerce reçoit son fait
    // (`OnProductionDayRetaken`) ; d'ici là, le handler de la liste éteint le
    // badge des commandes que le fournil a déjà inscrites (`InscribedOrdersReader`).
    offPlan: row.placedOffPlan && row.status === "placed",
    supply: row.supply,
    // Un manque décidé (E6b) n'attend plus : la colonne « décision attendue » se tait.
    // Une commande annulée non plus (plan A1, § 2.6) : le signal reste écrit —
    // c'est de l'histoire —, mais il n'y a plus rien à décider.
    shortfallReportedAt:
      shortfall !== undefined && shortfall.decidedAt === null && row.status !== "cancelled"
        ? (shortfall.reportedAt?.toISOString() ?? null)
        : null,
    paymentStatus: row.paymentStatus,
    settlement: settlementRegimeOf(
      row.paymentStatus,
      row.totalCents,
      row.settlementVenue,
      offerMarkOf(row.offerNature),
      row.intendedSettlement,
    ),
    fulfillmentMethod: row.fulfillmentMethod,
    fulfillmentDay:
      row.requestedDeliveryDate === null
        ? null
        : row.requestedDeliveryDate.toISOString().slice(0, 10),
    clientele: row.clientele,
    siteId: siteIdOf(row.pickupAddress),
    pickupLabel: pickupLabelOf(row.pickupAddress),
    fulfillmentWindow: windowOf(fulfillmentOf(row.fulfillment)),
    subtotalCents: row.subtotalCents,
    vatCents: row.vatCents,
    totalCents: row.totalCents,
    customerLabel: customerLabelOf(row),
    companyId: row.companyId,
    companyDisplayName: row.company === null ? null : companyDisplayName(row.company),
    parentCompanyDisplayName:
      row.company?.parentCompany === null || row.company?.parentCompany === undefined
        ? null
        : companyDisplayName(row.company.parentCompany),
    origin: orderOriginOf(row),
    entryOrigin: orderEntryOriginOf(row),
    externalOrderNumber: row.externalOrderNumber,
    ...(row.supplementOf?.kind === GESTURE_SUPPLEMENT_KIND
      ? { gestureOnOrderNumber: row.supplementOf.originOrder.orderNumber }
      : {}),
    ...(row.supplementOf !== null && isMovedToNote(row)
      ? { movedToOrderNumber: row.supplementOf.originOrder.orderNumber }
      : {}),
    ...(catchUp === null ? {} : { catchUp }),
  };
}
