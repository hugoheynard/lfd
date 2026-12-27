import type { ReminderPersonView } from "@lfd/backoffice-contracts";
import { companyDisplayName, IN_HOUSE_OFFER_NATURE } from "@lfd/contracts";
import { orderPretaxCents } from "@lfd/money";
import { Injectable } from "@nestjs/common";

import { Prisma } from "../../../platform/database/client/client.js";
import { PrismaService } from "../../../platform/database/prisma.service.js";
import {
  NOTED_CONTACT_FACTS,
  withoutWithdrawnContacts,
} from "../../account/domain/services/withdrawn-contacts.js";
import {
  holderEmailOf,
  OWNER_ACCOUNT_EMAIL,
  type HolderEmailSource,
} from "../../account/infrastructure/holder-email.projection.js";
import { orderOriginOf } from "../../orders/domain/services/order-origin.js";
import {
  OrderRemindersReader,
  type DayOrders,
  type LastOrders,
  type NotedReminder,
  type OrderSinceContact,
  type RemindableCompany,
} from "../domain/ports/order-reminders.reader.js";
import { notedContactOf } from "./noted-contact-payload.js";

const COMPANY_SUBJECT = "company";

/** Ni brouillon, ni annulée : la règle d'`OrderRhythmReader`. */
const NOT_LIVE = ["draft", "cancelled"] as const;

function liveOrders(): Prisma.OrderWhereInput {
  return { status: { notIn: [...NOT_LIVE] } };
}

/** Offerte par l'équipe : du démarchage. Une commande interne n'en est pas une. */
function isOffered(offerNature: string | null): boolean {
  return offerNature !== null && offerNature !== IN_HOUSE_OFFER_NATURE;
}

/** Une ligne de {@link PrismaOrderRemindersReader.lastOrders}, telle que le SQL la nomme. */
interface LastOrderRow {
  readonly companyId: string;
  readonly orderId: string;
  readonly orderNumber: string;
  readonly placedAt: Date;
  readonly subtotalCents: number;
  readonly discountCents: number;
  readonly voucherDiscountCents: number;
  readonly deliveryFeeCents: number;
  readonly lateFeeCents: number;
  readonly offerNature: string | null;
  /** Combien de commandes de cette sorte le compte a passées. */
  readonly orders: number;
}

/**
 * Lit les relances en lots. Le journal et les commandes vivent dans deux
 * schémas : ils se rapprochent en mémoire, jamais par une jointure.
 */
@Injectable()
export class PrismaOrderRemindersReader extends OrderRemindersReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async companies(): Promise<readonly RemindableCompany[]> {
    const rows = await this.prisma.company.findMany({
      where: { archivedAt: null, status: { not: "terminated" } },
      select: {
        id: true,
        reference: true,
        raisonSociale: true,
        enseigne: true,
        status: true,
        contactPrenom: true,
        contactNom: true,
        contactFonction: true,
        contactEmail: true,
        contactTelephone: true,
        memberships: OWNER_ACCOUNT_EMAIL,
        contacts: {
          select: {
            id: true,
            prenom: true,
            nom: true,
            fonction: true,
            email: true,
            telephone: true,
            role: true,
          },
          orderBy: { createdAt: "asc" },
        },
        parentCompany: { select: { id: true, raisonSociale: true, enseigne: true } },
      },
    });
    return rows.map((row) => ({
      companyId: row.id,
      reference: row.reference,
      name: companyDisplayName(row),
      status: row.status,
      parent:
        row.parentCompany === null
          ? null
          : { id: row.parentCompany.id, name: companyDisplayName(row.parentCompany) },
      contactName: `${row.contactPrenom} ${row.contactNom}`.trim(),
      contactPhone: row.contactTelephone,
      contactRole: holderEmailOf(row).trim() === "" ? null : "owner",
      contacts: [...holderOf(row), ...row.contacts.map(personOf)],
    }));
  }

  /**
   * `DISTINCT ON` : la base rend deux lignes au plus par compte, là où le
   * `distinct` de Prisma lirait toutes les commandes pour les écarter ensuite.
   */
  async lastOrders(): Promise<LastOrders> {
    const rows = await this.prisma.$queryRaw<LastOrderRow[]>(Prisma.sql`
      SELECT DISTINCT ON ("o"."company_id", "kind"."offered")
        "o"."company_id" AS "companyId",
        "o"."id" AS "orderId",
        "o"."order_number" AS "orderNumber",
        "o"."created_at" AS "placedAt",
        "o"."subtotal_cents" AS "subtotalCents",
        "o"."discount_cents" AS "discountCents",
        "o"."voucher_discount_cents" AS "voucherDiscountCents",
        "o"."delivery_fee_cents" AS "deliveryFeeCents",
        "o"."late_fee_cents" AS "lateFeeCents",
        "o"."offer_nature" AS "offerNature",
        (COUNT(*) OVER (PARTITION BY "o"."company_id", "kind"."offered"))::int AS "orders"
      FROM "orders" "o"
      CROSS JOIN LATERAL (
        SELECT COALESCE("o"."offer_nature" <> ${IN_HOUSE_OFFER_NATURE}, false) AS "offered"
      ) "kind"
      WHERE "o"."company_id" IS NOT NULL
        AND "o"."status"::text NOT IN (${Prisma.join([...NOT_LIVE])})
      ORDER BY "o"."company_id", "kind"."offered", "o"."created_at" DESC, "o"."id" DESC`);
    return {
      ordered: new Map(
        rows
          .filter((row) => !isOffered(row.offerNature))
          .map((row) => [
            row.companyId,
            {
              orderId: row.orderId,
              orderNumber: row.orderNumber,
              placedAt: row.placedAt,
              pretaxCents: row.offerNature === null ? orderPretaxCents(row) : null,
              isFirst: row.orders === 1,
            },
          ]),
      ),
      offered: new Map(
        rows
          .filter((row) => isOffered(row.offerNature))
          .map((row) => [row.companyId, row.placedAt]),
      ),
    };
  }

  async ordersFor(day: string): Promise<DayOrders> {
    const rows = await this.prisma.order.groupBy({
      by: ["companyId", "offerNature"],
      where: { ...liveOrders(), requestedDeliveryDate: new Date(`${day}T00:00:00.000Z`) },
      _count: { _all: true },
    });
    const byCompany = new Map<string, number>();
    let total = 0;
    let offered = 0;
    for (const { companyId, offerNature, _count } of rows) {
      total += _count._all;
      if (isOffered(offerNature)) {
        offered += _count._all;
      } else if (companyId !== null) {
        byCompany.set(companyId, (byCompany.get(companyId) ?? 0) + _count._all);
      }
    }
    return { byCompany, total, offered };
  }

  async contactsSince(since: Date): Promise<readonly NotedReminder[]> {
    const rows = await this.prisma.activityEvent.findMany({
      where: {
        type: { in: [...NOTED_CONTACT_FACTS] },
        subjectType: COMPANY_SUBJECT,
        occurredAt: { gte: since },
      },
      select: {
        id: true,
        type: true,
        subjectId: true,
        occurredAt: true,
        actorName: true,
        payload: true,
      },
    });
    return withoutWithdrawnContacts(rows).flatMap((row) => {
      const contact = notedContactOf(row.payload);
      return contact === null
        ? []
        : [
            {
              contactId: row.id,
              companyId: row.subjectId,
              notedAt: row.occurredAt,
              day: contact.date,
              mode: contact.mode,
              by: row.actorName,
              note: contact.note ?? null,
            },
          ];
    });
  }

  async ordersAfter(since: ReadonlyMap<string, Date>): Promise<readonly OrderSinceContact[]> {
    const rows = await this.prisma.order.findMany({
      where: {
        ...liveOrders(),
        supply: { not: "after_the_fact" },
        AND: [
          { OR: [{ offerNature: null }, { offerNature: IN_HOUSE_OFFER_NATURE }] },
          { OR: [...since].map(([companyId, at]) => ({ companyId, createdAt: { gt: at } })) },
        ],
      },
      select: {
        id: true,
        companyId: true,
        orderNumber: true,
        createdAt: true,
        requestedDeliveryDate: true,
        placedByStaffId: true,
        fromSubscriptionId: true,
      },
    });
    return rows.flatMap((row) =>
      row.companyId === null
        ? []
        : [
            {
              companyId: row.companyId,
              orderId: row.id,
              orderNumber: row.orderNumber,
              placedAt: row.createdAt,
              serviceDay: row.requestedDeliveryDate?.toISOString().slice(0, 10) ?? null,
              origin: orderOriginOf(row),
            },
          ],
    );
  }
}

interface ContactRow {
  readonly id: string;
  readonly prenom: string;
  readonly nom: string;
  readonly fonction: string;
  readonly email: string;
  readonly telephone: string;
  readonly role: ReminderPersonView["role"];
}

function personOf(row: ContactRow): ReminderPersonView {
  return {
    contactId: row.id,
    name: `${row.prenom} ${row.nom}`.trim(),
    role: row.role,
    fonction: row.fonction,
    email: row.email,
    phone: row.telephone,
  };
}

interface HolderRow extends HolderEmailSource {
  readonly contactPrenom: string;
  readonly contactNom: string;
  readonly contactFonction: string;
  readonly contactTelephone: string;
}

/** Le détenteur, ou personne : sans adresse, la fiche n'en a pas (`projectContacts`). */
function holderOf(row: HolderRow): readonly ReminderPersonView[] {
  const email = holderEmailOf(row);
  if (email.trim() === "") {
    return [];
  }
  return [
    {
      contactId: null,
      name: `${row.contactPrenom} ${row.contactNom}`.trim(),
      role: "owner",
      fonction: row.contactFonction,
      email,
      phone: row.contactTelephone,
    },
  ];
}
