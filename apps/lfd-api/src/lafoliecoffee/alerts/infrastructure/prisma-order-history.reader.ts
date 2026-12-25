import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import type { AlertEvaluationContext } from "../domain/detectors/context.js";
import { evaluatedSkusByReadSku } from "../domain/sku-lineage.js";
import {
  AccountOrderHistoryReader,
  ProductNormReader,
  type AccountOrderHistory,
  type EvaluatedOrderBound,
} from "../domain/ports/order-history.reader.js";

/**
 * Les statuts qui **comptent** dans l'historique.
 *
 * `cancelled` en est exclu : une commande annulée n'a jamais été un achat, et la
 * compter ferait baisser une moyenne sans qu'aucun volume n'ait bougé. Les
 * commandes issues d'un abonnement, elles, sont dedans — c'est du volume réel, et
 * à LFC c'est même le volume principal.
 */
// Plan E7 reliquat (L5a) : en partie retirée, la commande reste un achat.
const COUNTED_STATUSES = [
  "placed",
  "confirmed",
  "in_production",
  // Décision de Hugo du 2026-10-26 : « prête » compte — elle comptait la veille en `confirmed`.
  "ready",
  "partially_handed_over",
  "fulfilled",
] as const;

/**
 * L'historique d'un compte, en **trois** requêtes quelle que soit la taille du
 * panier — jamais une par ligne.
 */
@Injectable()
export class PrismaAccountOrderHistoryReader extends AccountOrderHistoryReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async read(input: {
    readonly companyId: string;
    readonly evaluatedOrder: EvaluatedOrderBound | null;
    readonly skus: readonly string[];
    readonly ancestors: ReadonlyMap<string, readonly string[]>;
    readonly windowDays: number;
    readonly maxOrdersPerSku: number;
    readonly now: Date;
  }): Promise<AccountOrderHistory> {
    // La lignée entière est lue, puis chaque ligne rendue au SKU évalué qui en
    // descend : une déclinaison détachée garde son historique (L7d-bis).
    const owners = evaluatedSkusByReadSku(input.skus, input.ancestors);
    const readSkus = [...owners.keys()];
    const since = new Date(input.now.getTime() - input.windowDays * DAY_MS);
    const walled = {
      companyId: input.companyId,
      status: { in: [...COUNTED_STATUSES] },
      // Les commandes d'AVANT celle qu'on évalue, et non « toutes sauf elle » :
      // une commande passée pendant que l'évaluation attendait sur le bus n'est
      // pas son historique. À instant égal, les autres commandes comptent (cf.
      // `before`). Rien à borner lors d'un contrôle de panier : rien n'est écrit.
      ...(input.evaluatedOrder === null ? {} : before(input.evaluatedOrder)),
    };

    const [recent, ever, previousOrderCount] = await Promise.all([
      // Un cadeau n'a pas été commandé : il ne fait ni une quantité habituelle, ni un
      // article déjà pris.
      // Les lignes récentes, triées : le découpage par SKU se fait en mémoire,
      // ce qui évite une requête par produit.
      this.prisma.orderLine.findMany({
        where: {
          sku: { in: readSkus },
          giftOfferId: null,
          order: { ...walled, createdAt: { gte: since } },
        },
        select: { sku: true, quantity: true, order: { select: { createdAt: true } } },
        orderBy: { order: { createdAt: "desc" } },
      }),
      // « Jamais commandé » ignore la fenêtre : un produit pris il y a trois ans
      // n'est pas un nouveau produit.
      this.prisma.orderLine.findMany({
        where: { sku: { in: readSkus }, giftOfferId: null, order: walled },
        select: { sku: true },
        distinct: ["sku"],
      }),
      this.prisma.order.count({ where: walled }),
    ]);

    const history = new Map<string, number[]>();
    for (const line of recent) {
      for (const sku of owners.get(line.sku) ?? []) {
        const quantities = history.get(sku) ?? [];
        if (quantities.length < input.maxOrdersPerSku) {
          quantities.push(line.quantity);
          history.set(sku, quantities);
        }
      }
    }
    return {
      history,
      everOrdered: new Set(ever.flatMap((line) => owners.get(line.sku) ?? [])),
      previousOrderCount,
    };
  }
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** La norme catalogue, lue depuis la projection — jamais agrégée à la volée. */
@Injectable()
export class PrismaProductNormReader extends ProductNormReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async read(skus: readonly string[]): Promise<AlertEvaluationContext["norms"]> {
    const rows = await this.prisma.productNorm.findMany({ where: { sku: { in: [...skus] } } });
    return new Map(
      rows.map((row) => [
        row.sku,
        { medianQuantity: Number(row.medianQuantity), sampleLines: row.sampleLines },
      ]),
    );
  }
}

/**
 * Les commandes passées avant `order`, et celles du **même instant**, sauf
 * elle-même.
 *
 * À instant égal, les autres comptent — comme sous la règle d'avant. Les
 * départager par l'identifiant (aléatoire) rendait l'historique instable : la
 * graine de démo pose plusieurs commandes au même instant exact, et le nombre
 * d'alertes changeait d'un rechargement à l'autre (`dev-scenario-stability`,
 * constaté le 2026-10-10). La course fermée ici n'en dépend pas : une commande
 * passée pendant que l'évaluation attendait porte un instant plus tardif.
 */
function before(order: EvaluatedOrderBound): {
  OR: ({ createdAt: { lt: Date } } | { createdAt: Date; id: { not: string } })[];
} {
  return {
    OR: [
      { createdAt: { lt: order.placedAt } },
      { createdAt: order.placedAt, id: { not: order.id } },
    ],
  };
}
