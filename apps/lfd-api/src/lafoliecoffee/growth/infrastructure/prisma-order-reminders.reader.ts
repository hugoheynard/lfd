import { companyDisplayName } from "@lfd/contracts";
import { Injectable } from "@nestjs/common";

import type { Prisma } from "../../../platform/database/client/client.js";
import { PrismaService } from "../../../platform/database/prisma.service.js";
import { ACCOUNT_FACTS } from "../../account/domain/events/account-facts.js";
import { orderOriginOf } from "../../orders/domain/services/order-origin.js";
import {
  OrderRemindersReader,
  type NotedReminder,
  type OrderSinceContact,
  type RemindableCompany,
} from "../domain/ports/order-reminders.reader.js";
import { notedContactOf } from "./noted-contact-payload.js";

const COMPANY_SUBJECT = "company";

/** Ni brouillon, ni annulée : la règle d'`OrderRhythmReader`. */
function liveOrders(): Prisma.OrderWhereInput {
  return { status: { notIn: ["draft", "cancelled"] } };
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
        contactTelephone: true,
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
    }));
  }

  async lastOrders(): Promise<ReadonlyMap<string, Date>> {
    const rows = await this.prisma.order.groupBy({
      by: ["companyId"],
      where: { ...liveOrders(), companyId: { not: null } },
      _max: { createdAt: true },
    });
    return new Map(
      rows.flatMap((row) =>
        row.companyId === null || row._max.createdAt === null
          ? []
          : [[row.companyId, row._max.createdAt] as const],
      ),
    );
  }

  async orderedFor(day: string): Promise<ReadonlySet<string>> {
    const rows = await this.prisma.order.findMany({
      where: {
        ...liveOrders(),
        companyId: { not: null },
        requestedDeliveryDate: new Date(`${day}T00:00:00.000Z`),
      },
      distinct: ["companyId"],
      select: { companyId: true },
    });
    return new Set(rows.flatMap((row) => (row.companyId === null ? [] : [row.companyId])));
  }

  async contactsSince(since: Date): Promise<readonly NotedReminder[]> {
    const rows = await this.prisma.activityEvent.findMany({
      where: {
        type: ACCOUNT_FACTS.companyContacted,
        subjectType: COMPANY_SUBJECT,
        occurredAt: { gte: since },
      },
      select: { subjectId: true, occurredAt: true, actorName: true, payload: true },
    });
    return rows.flatMap((row) => {
      const contact = notedContactOf(row.payload);
      return contact === null
        ? []
        : [
            {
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
        OR: [...since].map(([companyId, at]) => ({ companyId, createdAt: { gt: at } })),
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
