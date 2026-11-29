import { billingAddressPayloadSchema } from "@lfd/contracts";
import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../platform/database/prisma.service.js";
import type { Prisma } from "../../platform/database/client/client.js";
import { type OpenStopRow, OpenStopRowsReader } from "../domain/ports/open-stop-rows.reader.js";
import { ORDER_STOP, orderStopsOnly } from "./order-stop.js";

/**
 * **Adaptateur Prisma des arrêts restés ouverts** — les tables de la
 * livraison seules : l'arrêt, sa tournée, et ce que le départ a figé (numéro,
 * client, adresse). Aucune lecture du commerce.
 *
 * Le `where` est celui de « Non remis » (`PrismaUndeliveredStopsReader`,
 * recopié et relu le 2026-11-29) : les deux listes doivent dire la même
 * chose d'un même arrêt. Le compte et la page partent du même filtre.
 */
@Injectable()
export class PrismaOpenStopRowsReader extends OpenStopRowsReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async page(
    today: string,
    window: { readonly offset: number; readonly limit: number },
  ): Promise<{ readonly rows: readonly OpenStopRow[]; readonly total: number }> {
    const where = openStopWhere(today);
    // Séquentiel : sous une unité de travail, deux lectures partageraient le client.
    const total = await this.prisma.deliveryRoundStop.count({ where });
    const rows = await this.prisma.deliveryRoundStop.findMany({
      where,
      orderBy: [{ serviceDay: "asc" }, { roundId: "asc" }, { position: "asc" }],
      skip: window.offset,
      take: window.limit,
      select: {
        id: true,
        orderId: true,
        serviceDay: true,
        round: {
          select: {
            id: true,
            vehicleName: true,
            passage: true,
            departedAt: true,
            returnedAt: true,
          },
        },
        execution: {
          select: { reference: true, customerLabel: true, departedAt: true, address: true },
        },
      },
    });
    return { rows: orderStopsOnly(rows).flatMap(openStopRowOf), total };
  }
}

/** Arrêt de commande ni retiré ni clos, tournée partie, et rentrée — ou d'un jour passé. */
function openStopWhere(today: string): Prisma.DeliveryRoundStopWhereInput {
  return {
    ...ORDER_STOP,
    removedAt: null,
    closedAt: null,
    round: { departedAt: { not: null } },
    OR: [{ round: { returnedAt: { not: null } } }, { serviceDay: { lt: today } }],
  };
}

interface OpenStopRecord {
  readonly id: string;
  readonly orderId: string;
  readonly serviceDay: string;
  readonly round: {
    readonly id: string;
    readonly vehicleName: string;
    readonly passage: number;
    readonly departedAt: Date | null;
    readonly returnedAt: Date | null;
  };
  readonly execution: {
    readonly reference: string;
    readonly customerLabel: string;
    readonly departedAt: Date;
    readonly address: Prisma.JsonValue;
  } | null;
}

function openStopRowOf(record: OpenStopRecord): OpenStopRow[] {
  // Le filtre garantit le départ ; l'exécution le porte aussi, figé.
  const departedAt = record.execution?.departedAt ?? record.round.departedAt;
  if (departedAt === null) {
    return [];
  }
  return [
    {
      stopId: record.id,
      roundId: record.round.id,
      vehicleName: record.round.vehicleName,
      passage: record.round.passage,
      serviceDay: record.serviceDay,
      departedAt,
      returnedAt: record.round.returnedAt,
      orderId: record.orderId,
      reference: record.execution?.reference ?? "",
      customerLabel: record.execution?.customerLabel ?? "",
      address: shortAddressOf(record.execution?.address ?? null),
    },
  ];
}

/**
 * « 12 rue du Test, 73150 Val d'Isère » — l'adresse figée, VALIDÉE et jamais
 * castée : une forme inattendue s'affiche vide plutôt que fausse.
 */
function shortAddressOf(raw: Prisma.JsonValue): string {
  const parsed = billingAddressPayloadSchema.safeParse(raw);
  if (!parsed.success) {
    return "";
  }
  const { ligne1, codePostal, ville } = parsed.data;
  return [ligne1, `${codePostal} ${ville}`.trim()].filter((part) => part.trim() !== "").join(", ");
}
