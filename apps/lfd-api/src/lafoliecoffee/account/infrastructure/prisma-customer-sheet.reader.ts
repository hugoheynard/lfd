import { Injectable } from "@nestjs/common";
import { COMMERCIAL_TIMELINE_TYPES } from "@lfd/contracts";
import type { CustomerOrderLine, CustomerSheetView, SubAccountParentView } from "@lfd/contracts";

import { CompanyFollowAspect, OrderStatus } from "../../../platform/database/client/client.js";
import { PrismaService } from "../../../platform/database/prisma.service.js";
import { RecurringBasketCounts } from "../../../recurring/channels/commerce/index.js";
import { CustomerSheetReader } from "../domain/ports/customer-sheet.reader.js";
import { commercialTimeline } from "../domain/services/commercial-timeline.js";
import { averageTicket, spendTrend, trendWindows } from "../domain/services/customer-stats.js";
import { activationCarrierOf } from "./activation-carrier.projection.js";
import { companyStatusOf } from "./company-status.js";
import { ACCOUNT_FACTS } from "../domain/events/account-facts.js";
import { withoutWithdrawnContacts } from "../domain/services/withdrawn-contacts.js";
import { holderEmailOf, OWNER_ACCOUNT_EMAIL } from "./holder-email.projection.js";

/**
 * Combien de commandes récentes la fiche montre — de quoi ouvrir la conversation.
 *
 * **Cinq**, et non huit : la carte les rend toutes, et huit lignes en faisaient
 * une liste qu'on parcourt au lieu d'un rappel qu'on lit. Ce qui dépasse est à
 * un clic, dans l'onglet Commandes, qui pagine et filtre. Baisser ce nombre
 * n'ôte rien à personne d'autre — le seul autre lecteur du champ est la
 * métrique « Dernière commande » du cockpit, qui ne prend que `[0]`
 * (vérifié le 2026-09-13).
 */
const RECENT_ORDERS = 5;

/**
 * Combien d'interactions l'historique remonte. Borné : au-delà, on ne relit plus
 * avant un appel — on fouille, et ce n'est pas ce que cette colonne sert à faire.
 */
const TIMELINE_ENTRIES = 30;

/**
 * Ce qui **compte comme du chiffre** : tout sauf les annulées et les brouillons.
 * Une commande annulée n'a jamais été de l'argent ; un brouillon ne l'est pas
 * encore. Les compter gonflerait le total et fausserait le panier moyen.
 */
const REVENUE_STATUSES: readonly OrderStatus[] = [
  OrderStatus.placed,
  OrderStatus.confirmed,
  OrderStatus.in_production,
  // Décision de Hugo du 2026-10-26 : « prête » compte — elle comptait la veille en `confirmed`.
  OrderStatus.ready,
  // Plan E7 reliquat (L5a) : en partie retirée, la commande reste une commande passée.
  OrderStatus.partially_handed_over,
  OrderStatus.fulfilled,
];

/**
 * Lecture Prisma de la fiche client. Les agrégats sont demandés à **Postgres**
 * (`aggregate` / `count`), pas calculés en mémoire : un compte à quatre ans de
 * commandes ne doit pas traverser le réseau pour qu'on en fasse une somme.
 */
@Injectable()
export class PrismaCustomerSheetReader extends CustomerSheetReader {
  constructor(
    private readonly prisma: PrismaService,
    private readonly baskets: RecurringBasketCounts,
  ) {
    super();
  }

  async read(companyId: string, now: Date): Promise<CustomerSheetView | null> {
    const company = await this.prisma.company.findUnique({
      where: { id: companyId },
      include: {
        parentCompany: { select: { id: true, enseigne: true, raisonSociale: true } },
        // L'adresse du détenteur se lit sur son compte (`holderEmailOf`).
        memberships: OWNER_ACCOUNT_EMAIL,
        // Le suivi `billing` qui agit à `now` fait du sous-compte un SITE (T29).
        follows: {
          where: {
            aspect: CompanyFollowAspect.billing,
            validFrom: { lte: now },
            OR: [{ validTo: null }, { validTo: { gt: now } }],
          },
          select: { validFrom: true },
          take: 1,
        },
      },
    });
    if (company === null) {
      return null;
    }
    const { since, previousSince } = trendWindows(now);
    const revenue = { companyId, status: { in: [...REVENUE_STATUSES] } };
    const [all, last30, previous30, recurringBasketsCount, recentOrders, timeline] =
      await Promise.all([
        this.prisma.order.aggregate({ where: revenue, _sum: { totalCents: true }, _count: true }),
        this.sumBetween(revenue, since, now),
        this.sumBetween(revenue, previousSince, since),
        this.countRecurringBaskets(companyId),
        this.prisma.order.findMany({
          where: { companyId },
          orderBy: { createdAt: "desc" },
          take: RECENT_ORDERS,
          select: { id: true, orderNumber: true, createdAt: true, status: true, totalCents: true },
        }),
        // L'historique vient du JOURNAL, seule trace horodatée des interactions —
        // mais FILTRÉ au commercial : une reco affichée ou une étape technique
        // n'apprend rien avant un appel, et noie ce qui compte.
        this.prisma.activityEvent.findMany({
          where: {
            subjectType: "company",
            subjectId: companyId,
            // Les annulations se lisent pour écarter les contacts qu'elles visent.
            type: { in: [...COMMERCIAL_TIMELINE_TYPES, ACCOUNT_FACTS.companyContactWithdrawn] },
          },
          orderBy: { occurredAt: "desc" },
          take: TIMELINE_ENTRIES,
          select: {
            id: true,
            type: true,
            occurredAt: true,
            actorType: true,
            actorName: true,
            payload: true,
          },
        }),
      ]);

    const totalSpentCents = all._sum.totalCents ?? 0;
    return {
      companyId: company.id,
      reference: company.reference,
      raisonSociale: company.raisonSociale,
      enseigne: company.enseigne,
      nafCode: company.nafCode,
      status: companyStatusOf(company.status),
      createdAt: company.createdAt.toISOString(),
      activatedAt: company.activatedAt?.toISOString() ?? null,
      contactName: `${company.contactPrenom} ${company.contactNom}`.trim(),
      contactEmail: holderEmailOf(company),
      contactPhone: company.contactTelephone,
      parent: sheetParentOf(company.parentCompany, company.follows.length > 0),
      stats: {
        totalSpentCents,
        ordersCount: all._count,
        recurringBasketsCount,
        averageTicketCents: averageTicket(totalSpentCents, all._count),
        trend: spendTrend(last30, previous30),
      },
      recentOrders: recentOrders.map(toOrderLine),
      timeline: commercialTimeline(
        withoutWithdrawnContacts(timeline).map(({ payload, ...entry }) => ({
          ...entry,
          carriedBy: activationCarrierOf(entry.type, payload),
        })),
      ),
    };
  }

  /** La somme encaissée sur une fenêtre — bornes `[from, to[`. */
  private async sumBetween(
    where: { companyId: string; status: { in: OrderStatus[] } },
    from: Date,
    to: Date,
  ): Promise<number> {
    const result = await this.prisma.order.aggregate({
      where: { ...where, createdAt: { gte: from, lt: to } },
      _sum: { totalCents: true },
    });
    return result._sum.totalCents ?? 0;
  }

  /**
   * Les paniers récurrents **actifs** de la société.
   *
   * Passe par ses **membres** : un panier appartient à une personne, pas à
   * une société. Le compte est demandé aux paniers récurrents, par leur canal :
   * la fiche ne lit pas leurs tables.
   */
  private async countRecurringBaskets(companyId: string): Promise<number> {
    const members = await this.prisma.membership.findMany({
      where: { companyId },
      select: { userId: true },
    });
    if (members.length === 0) {
      return 0;
    }
    return this.baskets.activeOf(members.map((member) => member.userId));
  }
}

function toOrderLine(row: {
  id: string;
  orderNumber: string;
  createdAt: Date;
  status: CustomerOrderLine["status"];
  totalCents: number;
}): CustomerOrderLine {
  return {
    id: row.id,
    orderNumber: row.orderNumber,
    placedAt: row.createdAt.toISOString(),
    status: row.status,
    totalCents: row.totalCents,
  };
}

/**
 * Le principal pour l'en-tête de la fiche (T28) : son nom d'usage, et ce
 * qu'est ce sous-compte pour lui — un site s'il est facturé à son nom, une
 * entité sinon (T29).
 */
function sheetParentOf(
  parent: { id: string; enseigne: string; raisonSociale: string } | null,
  billingFollowed: boolean,
): SubAccountParentView | null {
  if (parent === null) {
    return null;
  }
  return {
    id: parent.id,
    enseigne: parent.enseigne === "" ? parent.raisonSociale : parent.enseigne,
    kind: billingFollowed ? "site" : "entity",
  };
}
