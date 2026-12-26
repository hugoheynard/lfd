import { Injectable } from "@nestjs/common";

import { OrderStatus, type Prisma } from "../../../platform/database/client/client.js";
import { PrismaService } from "../../../platform/database/prisma.service.js";
import {
  OrderInvoiceSeparation,
  type NamedOrder,
} from "../domain/entities/order-invoice-separation.js";
import type { OrderInvoiceSeparationReader } from "../domain/ports/order-invoice-separation.reader.js";
import { OrderInvoiceSeparationRepository } from "../domain/ports/order-invoice-separation.repository.js";
import { offerMarkOf, settlementRegimeOf } from "../domain/services/settlement-regime.js";

const SEPARATION_ORDER_SELECT = {
  id: true,
  orderNumber: true,
  placedByUserId: true,
  companyId: true,
  billedCompanyId: true,
  status: true,
  paymentStatus: true,
  totalCents: true,
  settlementVenue: true,
  offerNature: true,
  intendedSettlement: true,
  separateInvoiceOrderId: true,
  supplementOf: { select: { originOrder: { select: { id: true, orderNumber: true } } } },
} as const satisfies Prisma.OrderSelect;

type SeparationRow = Prisma.OrderGetPayload<{ select: typeof SEPARATION_ORDER_SELECT }>;

/** Une commande née d'une autre, et celle dont elle partage toujours la facture. */
interface FamilyMember {
  readonly id: string;
  readonly leader_id: string;
}

/**
 * La facture à part d'une commande sur `orders` : la commande, ses compléments
 * (`order_supplement`), ses reliquats transformés (`backorder`) et leurs
 * propres compléments et reliquats. Une classe pour les deux ports, liés
 * chacun par le module.
 */
@Injectable()
export class PrismaOrderInvoiceSeparationRepository
  extends OrderInvoiceSeparationRepository
  implements OrderInvoiceSeparationReader
{
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  /**
   * L'ordre binaire des identifiants, celui d'`OrderRowsLock` : un geste et une
   * émission sur les mêmes commandes s'attendent, ils ne se bloquent pas. La
   * famille se relit une fois verrouillée : une commande née entre-temps se
   * verrouille à son tour, jusqu'à ce que rien de neuf n'apparaisse.
   */
  async lock(orderId: string): Promise<OrderInvoiceSeparation | null> {
    const locked = new Set<string>();
    let family = await this.familyOf(orderId);
    while (family.some((member) => !locked.has(member.id))) {
      const ids = family.map((member) => member.id);
      await this.prisma.$queryRaw`
        SELECT "id" FROM "public"."orders"
        WHERE "id" = ANY(${ids}::text[])
        ORDER BY "id" COLLATE "C"
        FOR UPDATE`;
      ids.forEach((id) => locked.add(id));
      family = await this.familyOf(orderId);
    }
    return this.assemble(orderId, family);
  }

  async find(orderId: string): Promise<OrderInvoiceSeparation | null> {
    return this.assemble(orderId, await this.familyOf(orderId));
  }

  async save(separation: OrderInvoiceSeparation): Promise<void> {
    const byMark = new Map<string | null, string[]>();
    for (const [orderId, mark] of separation.pendingMarks) {
      byMark.set(mark, [...(byMark.get(mark) ?? []), orderId]);
    }
    for (const [mark, orderIds] of byMark) {
      await this.prisma.order.updateMany({
        where: { id: { in: orderIds } },
        data: { separateInvoiceOrderId: mark },
      });
    }
  }

  /** La commande et tout ce qui en est né ; vide : commande inconnue. */
  private familyOf(orderId: string): Promise<readonly FamilyMember[]> {
    return this.prisma.$queryRaw<readonly FamilyMember[]>`
      WITH RECURSIVE "family" ("id", "leader_id") AS (
        SELECT "id", "id" FROM "public"."orders" WHERE "id" = ${orderId}
        UNION
        SELECT born."id",
               CASE WHEN born."is_supplement" THEN "family"."leader_id" ELSE born."id" END
          FROM "family"
          JOIN (
            SELECT "order_id" AS "id", "origin_order_id", TRUE AS "is_supplement"
              FROM "public"."order_supplement"
            UNION ALL
            SELECT "converted_order_id", "origin_order_id", FALSE
              FROM "public"."backorder"
             WHERE "converted_order_id" IS NOT NULL
          ) born ON born."origin_order_id" = "family"."id"
      )
      SELECT "id", "leader_id" FROM "family"`;
  }

  private async assemble(
    orderId: string,
    family: readonly FamilyMember[],
  ): Promise<OrderInvoiceSeparation | null> {
    const rows = await this.prisma.order.findMany({
      where: { id: { in: family.map((member) => member.id) } },
      select: SEPARATION_ORDER_SELECT,
    });
    const own = rows.find((row) => row.id === orderId);
    if (own === undefined) {
      return null;
    }
    const leaders = new Map(family.map((member) => [member.id, member.leader_id]));
    return OrderInvoiceSeparation.fromSnapshot({
      orderId: own.id,
      orderNumber: own.orderNumber,
      placedByUserId: own.placedByUserId,
      // Une commande d'avant la copie du payeur se relit sur la société qui l'a passée.
      payerCompanyId: own.billedCompanyId ?? own.companyId,
      cancelled: own.status === OrderStatus.cancelled,
      onAccount: isOnAccount(own),
      supplementOf: own.supplementOf === null ? null : namedOf(own.supplementOf.originOrder),
      separateOrder: await this.namedMarkOf(own),
      relatives: rows
        .filter(
          (row) => row.id !== orderId && row.status !== OrderStatus.cancelled && isOnAccount(row),
        )
        .map((row) => ({
          ...namedOf(row),
          leaderId: leaders.get(row.id) ?? row.id,
          separateOrderId: row.separateInvoiceOrderId,
        })),
    });
  }

  /** La commande de la marque : elle-même le plus souvent, sinon son origine, relue. */
  private async namedMarkOf(row: SeparationRow): Promise<NamedOrder | null> {
    const mark = row.separateInvoiceOrderId;
    if (mark === null) {
      return null;
    }
    if (mark === row.id) {
      return namedOf(row);
    }
    const origin = await this.prisma.order.findUnique({
      where: { id: mark },
      select: { id: true, orderNumber: true },
    });
    return origin === null ? { orderId: mark, orderNumber: mark } : namedOf(origin);
  }
}

function namedOf(row: { readonly id: string; readonly orderNumber: string }): NamedOrder {
  return { orderId: row.id, orderNumber: row.orderNumber };
}

/** Au compte d'une société : ce que l'assiette de la facture prend (`accountOrderWhere`). */
function isOnAccount(row: SeparationRow): boolean {
  return (
    row.companyId !== null &&
    settlementRegimeOf(
      row.paymentStatus,
      row.totalCents,
      row.settlementVenue,
      offerMarkOf(row.offerNature),
      row.intendedSettlement,
    ) === "account"
  );
}
