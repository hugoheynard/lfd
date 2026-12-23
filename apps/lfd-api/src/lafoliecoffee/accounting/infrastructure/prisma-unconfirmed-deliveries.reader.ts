import { companyDisplayName } from "@lfd/contracts";
import { orderPretaxCents } from "@lfd/money";
import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import { customerLabelOf } from "../../orders/infrastructure/handover-order.query.js";
import {
  UnconfirmedDeliveriesReader,
  type UnconfirmedDelivery,
} from "../domain/ports/unconfirmed-deliveries.reader.js";
import {
  accountOrderWhere,
  cardOrderAwaitingInvoiceWhere,
  retailOrderAwaitingSaleWhere,
} from "./billable-order-criterion.js";

/** `AAAA-MM-JJ`. */
const DAY_LENGTH = 10;

/** Le rang de la commande elle-même ; au-delà, un reste (plan E7 reliquat). */
const FIRST_RANK = 1;

/** Les BL encore à remettre : ni remis, ni annulés. */
const PENDING_NOTE_STATUSES = ["planned", "prepared"] as const;

/** `@db.Date` : minuit UTC du jour, dont la date ISO EST le jour de Paris. */
function utcMidnight(day: string): Date {
  return new Date(`${day}T00:00:00.000Z`);
}

/**
 * Les bons à constater : au compte (l'assiette sans sa fenêtre,
 * `accountOrderWhere`), payés par carte (`cardOrderAwaitingInvoiceWhere`) ou
 * payés en ligne par un particulier (`retailOrderAwaitingSaleWhere`),
 * pas soldés (`settled_on` nul, E6c2 — § 4.3), jour demandé passé. Une
 * commande remise en partie y reste, à son total COMMANDÉ, nommée « en
 * attente du reste » : rien n'est encore facturable — avec le jour prévu du
 * prochain reste (plan E7 reliquat, choix 18), pour qu'on ne relance pas un
 * client qui attend. Surface staff : aucune société
 * n'est filtrée, c'est la comptabilité qui lit.
 */
@Injectable()
export class PrismaUnconfirmedDeliveriesReader extends UnconfirmedDeliveriesReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async servedBefore(day: string): Promise<readonly UnconfirmedDelivery[]> {
    const rows = await this.prisma.order.findMany({
      where: {
        OR: [accountOrderWhere(), cardOrderAwaitingInvoiceWhere(), retailOrderAwaitingSaleWhere()],
        settledOn: null,
        requestedDeliveryDate: { lt: utcMidnight(day) },
      },
      orderBy: [{ requestedDeliveryDate: "asc" }, { orderNumber: "asc" }],
      select: {
        id: true,
        orderNumber: true,
        companyId: true,
        requestedDeliveryDate: true,
        fulfillmentMethod: true,
        subtotalCents: true,
        discountCents: true,
        voucherDiscountCents: true,
        deliveryFeeCents: true,
        lateFeeCents: true,
        createdAt: true,
        billedCompanyId: true,
        receivedOn: true,
        placedBy: { select: { firstName: true, lastName: true, email: true } },
        company: {
          select: {
            raisonSociale: true,
            enseigne: true,
            parentCompany: { select: { raisonSociale: true, enseigne: true } },
          },
        },
        deliveryNotes: {
          where: { rank: { gt: FIRST_RANK }, status: { in: [...PENDING_NOTE_STATUSES] } },
          orderBy: { serviceDay: "asc" },
          take: 1,
          select: { serviceDay: true },
        },
      },
    });
    return rows.flatMap((row) =>
      row.requestedDeliveryDate === null
        ? []
        : [
            {
              orderId: row.id,
              orderNumber: row.orderNumber,
              companyId: row.companyId,
              companyName: customerLabelOf(row),
              companyTradeName: row.company?.enseigne.trim() ?? "",
              parentCompanyName:
                row.company?.parentCompany === null || row.company?.parentCompany === undefined
                  ? null
                  : companyDisplayName(row.company.parentCompany),
              serviceDay: row.requestedDeliveryDate.toISOString().slice(0, DAY_LENGTH),
              fulfillmentMethod: row.fulfillmentMethod === "pickup" ? "pickup" : "delivery",
              totalHtCents: orderPretaxCents(row),
              placedAt: row.createdAt,
              billedCompanyId: row.billedCompanyId,
              awaitingRemainder: row.receivedOn !== null,
              remainderPlannedOn:
                row.deliveryNotes[0]?.serviceDay?.toISOString().slice(0, DAY_LENGTH) ?? null,
            },
          ],
    );
  }
}
