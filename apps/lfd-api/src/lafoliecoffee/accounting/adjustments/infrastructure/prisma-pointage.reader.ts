import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { LivePointagesReader, type LivePointage } from "../domain/ports/live-pointages.reader.js";
import { PointageHoldReader } from "../domain/ports/pointage-hold.store.js";
import { PointageReader } from "../domain/ports/pointage.reader.js";
import { heldForPointage, holdIsOn } from "../domain/services/pointage-hold.js";

/** `AAAA-MM-JJ`. */
const DAY_LENGTH = 10;

/**
 * **Ce que le pointage répond**, en lecture : à la facture (« lesquels
 * retiennent ma facture ? ») et à l'écran du payeur (les pointages vivants).
 * Une classe pour les deux ports, liés chacun par `useExisting`.
 *
 * `unpointedAmong` ne lit rien d'autre que le réglage tant qu'il est absent
 * ou éteint : la facture d'un passage sans blocage coûte une lecture d'une
 * ligne. Allumé, trois lectures séquentielles par lot de bons — leur jour de solde, leurs
 * rattrapages, leurs pointages vivants — et la règle pure
 * (`heldForPointage`) tranche. Mêmes bloc et schéma : `orders`,
 * `accounting_adjustment` et `order_pointage` sont lus par la comptabilité.
 */
@Injectable()
export class PrismaPointageReader extends PointageReader implements LivePointagesReader {
  constructor(
    private readonly prisma: PrismaService,
    private readonly holds: PointageHoldReader,
  ) {
    super();
  }

  async unpointedAmong(orderIds: readonly string[]): Promise<ReadonlySet<string>> {
    const hold = await this.holds.read();
    if (!holdIsOn(hold) || orderIds.length === 0) {
      return new Set();
    }
    const ids = [...orderIds];
    // Séquentiel, pas `Promise.all` : relu sous le verrou d'un groupe, dans
    // une unité de travail, les lectures partageraient le client de la
    // transaction, que `pg` file en silence.
    const orders = await this.prisma.order.findMany({
      where: { id: { in: ids } },
      select: { id: true, settledOn: true },
    });
    const adjusted = await this.prisma.accountingAdjustment.findMany({
      where: { orderId: { in: ids } },
      select: { orderId: true },
      distinct: ["orderId"],
    });
    const pointed = await this.prisma.orderPointage.findMany({
      where: { orderId: { in: ids }, retractedAt: null },
      select: { orderId: true },
    });
    const adjustedIds = new Set(adjusted.map((row) => row.orderId));
    const pointedIds = new Set(pointed.map((row) => row.orderId));
    return new Set(
      orders
        .filter((order) =>
          heldForPointage(
            {
              // `@db.Date` : minuit UTC, dont la date ISO EST le jour de Paris.
              settledOn: order.settledOn?.toISOString().slice(0, DAY_LENGTH) ?? null,
              adjusted: adjustedIds.has(order.id),
              pointed: pointedIds.has(order.id),
            },
            hold,
          ),
        )
        .map((order) => order.id),
    );
  }

  async liveOf(orderIds: readonly string[]): Promise<readonly LivePointage[]> {
    if (orderIds.length === 0) {
      return [];
    }
    return this.prisma.orderPointage.findMany({
      where: { orderId: { in: [...orderIds] }, retractedAt: null },
      select: { orderId: true, pointedAt: true, pointedByStaffId: true, note: true },
    });
  }
}
