import type { Prisma } from "../../../platform/database/client/client.js";
import {
  billingAddressPayloadSchema,
  isSettled,
  type BillingAddressPayload,
  type OutsideSettlementView,
} from "@lfd/contracts";
import { pieceTally, saleQuantity, type SaleUnit } from "@lfd/money";

import { FIRST_SHIPMENT_RANK } from "../../../production/channels/commerce/index.js";
import type { HandoverQueueWindow } from "../domain/ports/order.reader.js";
import type { OrderSupply } from "../domain/value-objects/order-supply.js";
import { collectsAtHandover } from "../domain/value-objects/settlement-venue.js";
import { fulfillmentOf, windowOf } from "./order-fulfillment.parse.js";
import { orderLineSaleUnitOf } from "./order-line-row.js";
import { preparedLinesOf } from "../domain/services/prepared-lines.js";
import {
  PREPARED_GIFT_SELECT,
  preparedGiftOf,
  type PreparedGiftRow,
} from "./order-gift.columns.js";
import { siteIdOf } from "./pickup-site.parse.js";
import { OUTSIDE_SETTLEMENT_SELECT, outsideSettlementOf } from "./outside-settlement.view.js";
import { abandonedOf, decisionMarkOf } from "./prisma-shortfall-aftermath.reader.js";
import { departingOf } from "./prisma-shortfall-decision.reader.js";
import { shortfallLinesOf } from "./prisma-order-shortfall.repository.js";
import { notAbandonedAttemptWhere } from "./abandoned-attempt.where.js";
import { awaitingShortfallDecisionOf } from "./awaiting-shortfall-decision.js";

/**
 * **La lecture d'une commande POUR LA REMISE**, partagée par les deux
 * adaptateurs qui la servent — et par eux seuls.
 *
 * ## Pourquoi un module, et surtout pas un verbe de plus sur `OrderReader`
 *
 * 🔴 Ces deux lectures servaient des méthodes publiées par `OrderReader` :
 * `findByHandoverToken`, `findHandoverByReference`, `findHandoverByOrderId`,
 * `expectedForHandoverOn`. Elles n'avaient aucun appelant dans `b2b` — elles
 * n'existaient que pour être **déléguées** par les adaptateurs des ports que la
 * remise déclare chez elle.
 *
 * C'est-à-dire que le commerce publiait une seconde fois, de son côté, des
 * besoins que la remise avait déjà nommés du sien. Un contexte qui publie un
 * verbe par consommateur finit par connaître ses consommateurs — et c'est la
 * dépendance qui revient par l'autre bout, celle que le `CLAUDE.md` interdit
 * pour `production → b2b`.
 *
 * Le port n'a donc pas été DÉCOUPÉ, il a RÉTRÉCI : quatre verbes sont partis,
 * et avec eux quatre méthodes mortes dans chacun de ses huit doublés.
 *
 * ## Ce que la délégation protégeait, et qui est protégé autrement
 *
 * Son JSDoc disait vrai : « recopier ici le `select` aurait rouvert la
 * divergence, avec une frontière de contexte au milieu ». Mais ce besoin-là
 * réclame un `select` partagé, pas une surface publique. Ce module est interne
 * à `infrastructure/` — aucun port ne le nomme, aucun contexte ne l'importe.
 *
 * Le précédent existait déjà : la lecture des commandes du fournil
 * (`PrismaDayOrdersSource`, qui implémentait seule le port jusqu'au lot T0 du
 * 2026-10-13) interroge Prisma directement, sans rien ajouter à `OrderReader`.
 */

/** Les deux jointures qui suffisent à nommer un client — rien de plus. */
interface NameableRow {
  readonly company: { readonly raisonSociale: string } | null;
  readonly placedBy: {
    readonly email: string;
    readonly firstName: string;
    readonly lastName: string;
  };
}

/**
 * Qui a commandé, en clair. La société prime quand il y en a une ; sinon la
 * personne, par son nom si on le connaît et par son e-mail sinon — jamais un
 * identifiant technique, qui ne dit rien au téléphone ni au comptoir.
 */
export function customerLabelOf(row: NameableRow): string {
  if (row.company !== null && row.company.raisonSociale !== "") {
    return row.company.raisonSociale;
  }
  const fullName = `${row.placedBy.firstName} ${row.placedBy.lastName}`.trim();
  return fullName === "" ? row.placedBy.email : fullName;
}

/**
 * **L'enseigne, quand elle dit quelque chose de plus.**
 *
 * 🔴 Deux absences se confondent dans cette colonne, et une seule réponse les
 * couvre : `enseigne` vaut `""` par défaut sur toute société qui n'en a jamais
 * déclaré (`account.prisma`), et une maison peut aussi avoir recopié sa raison
 * sociale dans les deux champs. Dans les deux cas le comptoir n'a qu'UN nom à
 * lire, et le rendre deux fois est pire que de ne pas le rendre : on croit à
 * deux clients homonymes le temps d'un regard.
 *
 * La comparaison est faite ici, au seul endroit qui lit la colonne. Laissée à
 * l'écran, elle serait refaite par chaque écran, et oubliée par un.
 */
export function tradeNameOf(
  company: { readonly enseigne: string } | null,
  customerLabel: string,
): string | null {
  const trade = company?.enseigne.trim() ?? "";
  return trade === "" || trade === customerLabel ? null : trade;
}

/**
 * Le nom du point de retrait figé à la commande. Le snapshot est validé plutôt
 * que casté — une commande antérieure au point de retrait n'en porte pas, et un
 * JSON d'une autre forme ne doit pas remonter en vue.
 */
export function pickupLabelOf(value: Prisma.JsonValue | null): string | null {
  const address = parseAddress(value);
  if (address === null || address.label === "") {
    return null;
  }
  return address.label;
}

/** Valide un snapshot d'adresse postale figée (retrait ou coursier), ou `null`. */
function parseAddress(value: Prisma.JsonValue | null): BillingAddressPayload | null {
  return value === null ? null : billingAddressPayloadSchema.parse(value);
}

/**
 * **« Attendue ce jour-là »** — le filtre que la file du comptoir, la feuille
 * de route et la composition des tournées partagent, écrit UNE fois.
 *
 * Trois règles, et elles lisent l'énuméré des statuts du commerce, donc elles
 * vivent ici : les **brouillons sont écartés** (une commande jamais passée
 * n'attend personne) ; les **tentatives de règlement par carte abandonnées sont
 * écartées** (jamais payées, elles n'ont jamais été attendues — décidé par Hugo
 * le 2026-11-13, `abandonedAttemptWhere`) ; les **vraies commandes
 * annulées sont rendues** (c'est à l'état de le dire, pas à une liste qui les
 * cache) ; les **compléments constatés après coup sont écartés** — nés
 * remis le jour de leur origine, ils ne sont jamais attendus, ni au comptoir,
 * ni dans une tournée, ni dans « Proposer » (`le-pointage-et-les-rattrapages.md`). Recopiées dans chaque adaptateur, elles divergeraient le jour où
 * l'une se corrige — et le comptoir et le livreur verraient deux journées
 * différentes.
 */
export function expectedOnWhere(day: string): Prisma.OrderWhereInput {
  return {
    requestedDeliveryDate: new Date(`${day}T00:00:00.000Z`),
    status: { not: "draft" },
    supply: { not: AFTER_THE_FACT },
    ...notAbandonedAttemptWhere(),
  };
}

/** La provenance d'un complément constaté après coup : jamais attendu. */
const AFTER_THE_FACT: OrderSupply = "after_the_fact";

/** Ce que la remise lit d'UNE commande. Aucun montant : on ne facture pas ici. */
/**
 * Ce qu'il faut lire d'une commande pour dire ce qui PART (`departureOf`) :
 * les lignes nommées, le manque signalé et sa décision. Partagé par le
 * comptoir et la feuille de route (2026-10-25).
 */
export const DEPARTURE_SELECT = {
  lines: { select: { sku: true, productNameSnapshot: true, quantity: true, saleUnit: true } },
  gift: PREPARED_GIFT_SELECT,
  // Le manque de la commande — son rang 1 — et sa décision : les lignes de
  // la commande sont celles du rang 1 (plan E7 reliquat, LB). Ce qui part
  // d'un reste se lit sur son BL (L8).
  shortfalls: {
    where: { rank: FIRST_SHIPMENT_RANK },
    select: {
      lines: true,
      // « Décision attendue » (`awaitingShortfallDecisionOf`) : le comptoir
      // refuse la remise normale tant qu'elle l'est.
      reportedAt: true,
      decidedAt: true,
      decision: {
        select: { decidedAt: true, decidedByStaffId: true, remainder: true, departing: true },
      },
    },
  },
} as const;

export const HANDOVER_SELECT = {
  id: true,
  orderNumber: true,
  status: true,
  // Le comptoir refuse une commande non réglée (`isSettled`, 2026-10-09).
  paymentStatus: true,
  // Réglée hors système : le comptoir dit le TTC à encaisser, ou qu'elle est
  // déjà réglée — en boutique, ou par une application tierce.
  ...OUTSIDE_SETTLEMENT_SELECT,
  totalCents: true,
  fulfillmentMethod: true,
  requestedDeliveryDate: true,
  pickupAddress: true,
  createdAt: true,
  companyId: true,
  placedByUserId: true,
  // La note est sur le bon qu'on coche : « sans sésame », « par la cour ».
  note: true,
  company: { select: { raisonSociale: true } },
  placedBy: { select: { email: true, firstName: true, lastName: true } },
  ...DEPARTURE_SELECT,
} as const;

/** Ce que la FILE lit de chaque commande du jour. Aucune ligne, un compte. */
export const HANDOVER_QUEUE_SELECT = {
  id: true,
  orderNumber: true,
  status: true,
  paymentStatus: true,
  fulfillmentMethod: true,
  pickupAddress: true,
  fulfillment: true,
  readyAt: true,
  createdAt: true,
  companyId: true,
  clientele: true,
  company: { select: { raisonSociale: true, enseigne: true } },
  placedBy: { select: { email: true, firstName: true, lastName: true } },
  ...DEPARTURE_SELECT,
} as const;

type HandoverRow = Prisma.OrderGetPayload<{ select: typeof HANDOVER_SELECT }>;
type QueueRow = Prisma.OrderGetPayload<{ select: typeof HANDOVER_QUEUE_SELECT }>;

/** La ligne → le sujet que la remise attend. */
export function toHandoverSubject(row: HandoverRow): {
  readonly orderId: string;
  readonly orderNumber: string;
  readonly placedByUserId: string;
  readonly customerLabel: string;
  readonly placedAt: Date;
  readonly requestedDeliveryDate: Date | null;
  readonly pickupLabel: string | null;
  readonly status: HandoverRow["status"];
  readonly settled: boolean;
  readonly awaitingShortfallDecision: boolean;
  readonly fulfillmentMethod: HandoverRow["fulfillmentMethod"];
  readonly note: string;
  readonly settleAtShopTill: { readonly totalCents: number } | null;
  readonly settledOutside: OutsideSettlementView | null;
  readonly lines: readonly DepartureLine[];
} {
  return {
    orderId: row.id,
    orderNumber: row.orderNumber,
    placedByUserId: row.placedByUserId,
    customerLabel: customerLabelOf(row),
    placedAt: row.createdAt,
    requestedDeliveryDate: row.requestedDeliveryDate,
    pickupLabel: pickupLabelOf(row.pickupAddress),
    status: row.status,
    // La définition du contrat, appliquée ici : le retrait ne connaît pas
    // l'énuméré du règlement.
    settled: isSettled(row.paymentStatus),
    awaitingShortfallDecision: awaitingShortfallDecisionOf(row),
    fulfillmentMethod: row.fulfillmentMethod,
    note: row.note,
    // Seule la caisse au retrait encaisse : un prépayé n'a plus rien à prendre.
    settleAtShopTill: collectsAtHandover(row.settlementVenue)
      ? { totalCents: row.totalCents }
      : null,
    settledOutside: outsideSettlementOf(row),
    lines: departureOf(row).lines,
  };
}

/** La ligne → une entrée de file. */
export function toQueueEntry(row: QueueRow): {
  readonly orderId: string;
  readonly reference: string;
  readonly customerLabel: string;
  readonly tradeName: string | null;
  readonly clientele: QueueRow["clientele"];
  readonly pickupLabel: string | null;
  readonly siteId: string | null;
  readonly fulfillmentMethod: QueueRow["fulfillmentMethod"];
  readonly window: HandoverQueueWindow | null;
  readonly totalUnits: number;
  readonly abandoned: readonly DepartureLine[];
  readonly status: string;
  readonly settled: boolean;
  readonly awaitingShortfallDecision: boolean;
  readonly readyAt: Date | null;
  readonly placedAt: Date;
} {
  const label = customerLabelOf(row);
  const departure = departureOf(row);
  return {
    orderId: row.id,
    reference: row.orderNumber,
    customerLabel: label,
    tradeName: tradeNameOf(row.company, label),
    // La colonne telle quelle, jamais redéduite de `companyId` : une ligne
    // nulle est d'avant la distinction, et le dire vaut mieux que deviner (D5).
    clientele: row.clientele,
    pickupLabel: pickupLabelOf(row.pickupAddress),
    siteId: siteIdOf(row.pickupAddress),
    fulfillmentMethod: row.fulfillmentMethod,
    window: windowOf(fulfillmentOf(row.fulfillment)),
    totalUnits: departingPieces(departure.lines),
    abandoned: departure.abandoned,
    status: row.status,
    settled: isSettled(row.paymentStatus),
    awaitingShortfallDecision: awaitingShortfallDecisionOf(row),
    readyAt: row.readyAt,
    placedAt: row.createdAt,
  };
}

/** Une ligne nommée : l'article, son nom à la commande, une quantité. */
export interface DepartureLine {
  readonly sku: string;
  readonly productName: string;
  /** Des pièces, ou des grammes si `saleUnit = "weight"` (P6). */
  readonly quantity: number;
  readonly saleUnit: SaleUnit;
}

/**
 * Les pièces qui partent, pour le comptoir et la feuille de route : un
 * article au poids compte pour une ligne, jamais ses grammes (plan
 * `pricing/vente-au-poids.md`, § 2) — et pour rien s'il ne part pas.
 */
export function departingPieces(lines: readonly DepartureLine[]): number {
  return lines.reduce(
    (sum, line) => sum + pieceTally(saleQuantity(line.quantity, line.saleUnit)),
    0,
  );
}

/** Ce qu'il faut d'une commande pour dire ce qui part au comptoir. */
interface DepartingRow {
  readonly id: string;
  readonly lines: readonly {
    readonly sku: string;
    readonly productNameSnapshot: string;
    readonly quantity: number;
    readonly saleUnit: string;
  }[];
  readonly gift: PreparedGiftRow | null;
  /** Le manque du rang 1, s'il en a un (au plus une ligne). */
  readonly shortfalls: readonly {
    readonly lines: Prisma.JsonValue | null;
    readonly decision: {
      readonly decidedAt: Date;
      readonly decidedByStaffId: string;
      readonly remainder: string;
      readonly departing: Prisma.JsonValue;
    } | null;
  }[];
}

/**
 * **Ce qui part, et ce qui ne part pas** (Hugo, 2026-10-25 : « est-ce que ça
 * se reflète au comptoir ? »). Les lignes de commande gardent le dû ; un départ
 * incomplet décidé les réduit aux quantités décidées — la même répartition que
 * `departingSourceOf` (première ligne d'un SKU d'abord, une ligne qui ne part
 * pas reste à zéro) — et nomme le reste abandonné par la lecture que le
 * colisage reçoit déjà (`abandonedOf`, `decisionMarkOf`).
 */
export function departureOf(row: DepartingRow): {
  readonly lines: readonly DepartureLine[];
  readonly abandoned: readonly DepartureLine[];
  /**
   * Le sort du reste décidé, `null` sans décision lisible. `abandoned` seul
   * aujourd'hui ; « à relivrer » viendra avec le reliquat (E7).
   */
  readonly remainder: "abandoned" | null;
} {
  const named = preparedLinesOf(row.lines, preparedGiftOf(row.gift)).map((line) => ({
    sku: line.sku,
    productName: line.productNameSnapshot,
    quantity: line.quantity,
    saleUnit: orderLineSaleUnitOf(line.sku, line.saleUnit),
  }));
  const shortfall = row.shortfalls[0];
  const decision = shortfall?.decision ?? null;
  if (shortfall === undefined || decision === null) {
    return { lines: named, abandoned: [], remainder: null };
  }
  const left = new Map(departingOf(row.id, decision.departing).map((l) => [l.sku, l.quantity]));
  const lines = named.map((line) => {
    const wanted = left.get(line.sku) ?? 0;
    const quantity = Math.min(wanted, line.quantity);
    left.set(line.sku, wanted - quantity);
    return { ...line, quantity };
  });
  const mark = decisionMarkOf(decision);
  const abandoned =
    mark === null || shortfall.lines === null
      ? []
      : abandonedOf(
          shortfallLinesOf(shortfall.lines),
          new Map(named.map((line) => [line.sku, line.productName])),
          new Map(named.map((line) => [line.sku, line.saleUnit])),
        );
  return { lines, abandoned, remainder: mark?.remainder ?? null };
}
