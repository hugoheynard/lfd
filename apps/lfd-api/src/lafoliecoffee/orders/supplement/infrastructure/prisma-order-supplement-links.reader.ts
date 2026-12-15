import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { TechnicalError } from "../../../../platform/shared/errors/app-error.js";
import {
  OrderSupplementLinksReader,
  type OrderSupplementLinkRecord,
  type SupplementGesture,
} from "../domain/ports/order-supplement-links.reader.js";
import { isMovedToNote, MOVED_TO_NOTE_SELECT } from "./moved-gesture-order.js";

const ISO_DAY_LENGTH = 10;

/** Une sorte hors du CHECK `order_supplement_kind_known` : une écriture hors de l'application. */
class SupplementKindUnknownError extends TechnicalError {
  constructor(orderId: string, kind: string) {
    super(
      "orders.supplement.kind_unknown",
      `Le lien du complément ${orderId} porte une sorte inconnue (« ${kind} ») : ` +
        "le rattrapage n'est pas affiché. Signalez-le à l'équipe technique.",
    );
  }
}

/**
 * L'adaptateur de {@link OrderSupplementLinksReader} : une lecture de
 * `order_supplement`, avec le numéro des deux commandes et le jour de
 * réception de l'origine.
 */
@Injectable()
export class PrismaOrderSupplementLinksReader extends OrderSupplementLinksReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async linksOf(orderIds: readonly string[]): Promise<readonly OrderSupplementLinkRecord[]> {
    if (orderIds.length === 0) {
      return [];
    }
    const ids = [...orderIds];
    const rows = await this.prisma.orderSupplement.findMany({
      where: { OR: [{ orderId: { in: ids } }, { originOrderId: { in: ids } }] },
      orderBy: { recordedAt: "asc" },
      select: {
        orderId: true,
        originOrderId: true,
        kind: true,
        reason: true,
        recordedAt: true,
        recordedByStaffId: true,
        proposalId: true,
        order: { select: { orderNumber: true, ...MOVED_TO_NOTE_SELECT } },
        originOrder: { select: { orderNumber: true, receivedOn: true } },
      },
    });
    const asked = new Set(ids);
    // Ramené sur le bon de son origine, il ne compte plus parmi ses compléments.
    const shown = rows.filter((row) => !isMovedToNote(row.order) || !asked.has(row.originOrderId));
    return shown.map((row) => ({
      supplementOrderId: row.orderId,
      supplementOrderNumber: row.order.orderNumber,
      originOrderId: row.originOrderId,
      originOrderNumber: row.originOrder.orderNumber,
      originReceivedOn: row.originOrder.receivedOn?.toISOString().slice(0, ISO_DAY_LENGTH) ?? null,
      gesture: gestureOf(row.orderId, row.kind),
      reason: row.reason,
      recordedAt: row.recordedAt,
      recordedByStaffId: row.recordedByStaffId,
      proposalId: row.proposalId,
      ...(isMovedToNote(row.order) ? { movedToNote: true as const } : {}),
    }));
  }
}

function gestureOf(orderId: string, kind: string): SupplementGesture {
  if (kind === "supplement" || kind === "substitution" || kind === "gesture") {
    return kind;
  }
  throw new SupplementKindUnknownError(orderId, kind);
}
